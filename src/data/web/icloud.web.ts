// icloud.web.ts — der iPhone-Kalender in der Web-App, hinter denselben Formen wie
// EventKit am iPhone. Der Abgleich selbst steht in icloudAbgleich.ts.
import type { DeviceCalendar, DeviceEvent, EventDraft } from '@/lib/deviceCalendar';
import { Fehlersatz } from '@/lib/fehlersatz';
import { melde } from '@/lib/undo';
import { useSettings } from '@/theme/settings.store';

import { meldeFremdes } from './idb';
import { unterschied, type Felder } from './ical';
import {
  icloudAendern, icloudAnlegen, icloudLoeschen, icloudRunde, icloudTermine, icloudTrennen, icloudVerbinden, insIphone, type IcloudTermin, type Rufen,
} from './icloudAbgleich';
import { useIcloud, vorgabe } from './icloudTyp';
import { rufen } from './server.web';

const rufe: Rufen = (daten) => rufen('icloud', daten);
const ausgeblendet = () => useSettings.getState().icloudAus;

// ─── Takt ───────────────────────────────────────────────────────────────────

const RUHE_MS = 55_000;
/** Ohne Verbindung (oder mit widerrufenem Passwort) nur ab und zu nachsehen, ob
 *  sie auf einem anderen Gerät hergestellt wurde. */
const SELTEN_MS = 10 * 60_000;
let zuletzt = 0;
let laeuft: Promise<void> | null = null;
let nochmal = false;
let spaeter: ReturnType<typeof setTimeout> | null = null;

const runde = async () => {
  zuletzt = Date.now();
  const tun = () => icloudRunde(rufe, ausgeblendet(), melde);
  // Sind mehrere Tabs offen, spricht immer nur einer mit Apple.
  await (navigator.locks ? navigator.locks.request('stoa-icloud', tun) : tun());
};

/** Nie zwei zugleich. `sofort`: es gibt etwas hinüberzubringen, oder jemand hat
 *  danach gefragt. */
export async function icloudTakt(sofort = false): Promise<void> {
  if (laeuft) {
    nochmal = nochmal || sofort;
    return laeuft;
  }
  const { benutzer, problem, offen } = useIcloud.getState();
  const abstand = benutzer && problem !== 'kennwort' ? RUHE_MS : SELTEN_MS;
  if (!sofort && !(offen > 0 && problem === null) && Date.now() - zuletzt < abstand) return;
  if (spaeter) clearTimeout(spaeter);
  spaeter = null;
  laeuft = (async () => {
    do {
      nochmal = false;
      await runde().catch(() => {});
    } while (nochmal);
  })();
  await laeuft;
  laeuft = null;
  const jetzt = useIcloud.getState();
  if (jetzt.benutzer && jetzt.problem === 'netz') spaeter = setTimeout(() => void icloudTakt(true), RUHE_MS);
}

export function icloudStarten(): void {
  // Einmal an der Uhr vorbei: beim Öffnen zählt der frische Stand.
  void icloudTakt(true);
  window.addEventListener('online', () => void icloudTakt(true));
}

// ─── Für die Einstellungen ──────────────────────────────────────────────────

/** Ein ausgeblendeter Kalender bleibt abgeglichen, er steht nur nirgends. */
export function kalenderZeigen(id: string, an: boolean): void {
  useSettings.setState((s) => ({ icloudAus: an ? s.icloudAus.filter((x) => x !== id) : [...s.icloudAus, id] }));
  meldeFremdes();
}
export function neuesNach(ziel: string): void {
  useSettings.setState({ neueTermineIn: ziel });
  meldeFremdes();
}

export async function verbinden(benutzer: string, kennwort: string): Promise<string | null> {
  const fehler = await icloudVerbinden(rufe, benutzer, kennwort);
  if (!fehler) void icloudTakt(true);
  return fehler;
}
export async function trennen(): Promise<boolean> {
  await laeuft;
  return icloudTrennen(rufe);
}
export async function alleInsIphone(): ReturnType<typeof insIphone> {
  const ziel = await neuesKommtIn();
  if (!ziel) return { zahl: 0, zurueck: async () => {} };
  const r = await insIphone(ziel);
  void icloudTakt(true);
  return { ...r, zurueck: () => r.zurueck().then(() => void icloudTakt(true)) };
}

// ─── Für den Kalender ───────────────────────────────────────────────────────

/** Der Kalender, in den Neues kommt; null = der eigene von Stoa. */
export async function neuesKommtIn(): Promise<string | null> {
  const { kalender } = useIcloud.getState();
  const { neueTermineIn } = useSettings.getState();
  if (neueTermineIn === 'stoa') return null;
  const da = kalender.filter((k) => !ausgeblendet().includes(k.id));
  return da.some((k) => k.id === neueTermineIn && k.schreibbar) ? neueTermineIn : vorgabe(da);
}

export async function icloudKalender(): Promise<DeviceCalendar[]> {
  return useIcloud
    .getState()
    .kalender.filter((k) => !ausgeblendet().includes(k.id))
    .map((k) => ({ id: k.id, title: k.name, color: k.farbe ?? '#7E8C5C', allowsModifications: k.schreibbar, sourceName: 'iCloud' }));
}

const alsFelder = (d: EventDraft): Required<Felder> => ({ title: d.title, notes: d.notes, location: d.location, zeit: { allDay: d.allDay, start: d.start, end: d.end } });

/** Wo der Termin bei Apple liegt. Als Wert am Termin, nicht nebenher nach Objekt
 *  gemerkt: React Query gibt Kopien weiter, und die fände man nicht wieder. */
type Griff = { iphone: { pfad: string; rid: number | null } };

function alsEreignis(t: IcloudTermin): DeviceEvent {
  return {
    key: t.key,
    id: t.id,
    calendarId: t.kalender,
    title: t.title || 'Ohne Titel',
    notes: t.notes,
    location: t.location,
    allDay: t.allDay,
    start: t.start,
    end: t.end,
    recurring: t.rid !== null,
    ...(t.gaeste ? { gaeste: true } : {}),
    ...(t.unklar ? { unklar: true } : {}),
    native: {
      iphone: { pfad: t.pfad, rid: t.rid },
      update: async (p: Parameters<DeviceEvent['native']['update']>[0]) => {
        const neu = alsFelder({
          title: p.title ?? t.title, notes: p.notes || null, location: p.location || null, allDay: p.allDay === true,
          start: new Date(p.startDate ?? t.start), end: new Date(p.endDate ?? t.end),
        });
        // Der Editor zeigt „Ohne Titel“; das ist kein Titel, den jemand vergeben hat.
        const felder = unterschied(t.title ? t : { ...t, title: 'Ohne Titel' }, neu);
        if (!(await icloudAendern(t.pfad, t.rid, felder))) throw new Fehlersatz('Diesen Termin gibt es im iPhone-Kalender nicht mehr.');
        void icloudTakt(true);
      },
    } as Griff as unknown as DeviceEvent['native'],
  };
}

export async function icloudListe(from: Date, to: Date): Promise<DeviceEvent[]> {
  return (await icloudTermine(from, to, ausgeblendet())).map(alsEreignis);
}

export async function icloudNeu(kalender: string, d: EventDraft): Promise<string | null> {
  const id = await icloudAnlegen(kalender, alsFelder(d));
  void icloudTakt(true);
  return id;
}

export async function icloudWeg(ev: DeviceEvent): Promise<(() => Promise<void>) | null> {
  const { pfad, rid } = (ev.native as unknown as Griff).iphone;
  const zurueck = await icloudLoeschen(pfad, rid);
  if (!zurueck) return null;
  void icloudTakt(true);
  return () => zurueck().then(() => void icloudTakt(true));
}
