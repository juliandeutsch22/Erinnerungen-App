// davKalender.web.ts — ein verbundener Kalender (iCloud, Google) in der Web-App,
// hinter denselben Formen wie EventKit am iPhone. Der Abgleich steht in davAbgleich.ts.
import type { DeviceCalendar, DeviceEvent, EventDraft } from '@/lib/deviceCalendar';
import { Fehlersatz } from '@/lib/fehlersatz';
import { melde } from '@/lib/undo';
import { useSettings } from '@/theme/settings.store';

import type { DavAbgleich, DavTermin, Rufen } from './davAbgleich';
import type { DavStand } from './davTyp';
import { unterschied, type Felder } from './ical';

/** Kennungen aller Kalender, die nirgends stehen sollen — gleich welcher Herkunft. */
export const ausgeblendet = () => useSettings.getState().icloudAus;

const RUHE_MS = 55_000;
/** Ohne Verbindung (oder mit widerrufenem Passwort) nur ab und zu nachsehen, ob
 *  sie auf einem anderen Gerät hergestellt wurde. */
const SELTEN_MS = 10 * 60_000;

const alsFelder = (d: EventDraft): Required<Felder> => ({ title: d.title, notes: d.notes, location: d.location, zeit: { allDay: d.allDay, start: d.start, end: d.end } });

/** Wo der Termin dort liegt. Als Wert am Termin, nicht nebenher nach Objekt
 *  gemerkt: React Query gibt Kopien weiter, und die fände man nicht wieder. */
type Griff = { dav: { pfad: string; rid: number | null } };

type Anbindung = {
  abgleich: DavAbgleich;
  stand: { getState: () => DavStand };
  rufe: Rufen;
  /** Name der Sperre zwischen mehreren Tabs. */
  schloss: string;
  name: string;
  /** Steht am Kalender als Herkunft. */
  herkunft: string;
  /** Klingelt das iPhone bei einem Termin mit eigenem Hinweis von selbst? */
  klingelt?: boolean;
};

export function davKalender({ abgleich, stand, rufe, schloss, name, herkunft, klingelt }: Anbindung) {
  let zuletzt = 0;
  let laeuft: Promise<void> | null = null;
  let nochmal = false;
  let spaeter: ReturnType<typeof setTimeout> | null = null;

  const runde = async () => {
    zuletzt = Date.now();
    const tun = () => abgleich.runde(rufe, ausgeblendet(), melde);
    // Sind mehrere Tabs offen, spricht immer nur einer mit dem Anbieter.
    await (navigator.locks ? navigator.locks.request(schloss, tun) : tun());
  };

  /** Nie zwei zugleich. `sofort`: es gibt etwas hinüberzubringen, oder jemand hat
   *  danach gefragt. */
  async function takt(sofort = false): Promise<void> {
    if (laeuft) {
      nochmal = nochmal || sofort;
      return laeuft;
    }
    const { benutzer, problem, offen } = stand.getState();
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
    const jetzt = stand.getState();
    if (jetzt.benutzer && jetzt.problem === 'netz') spaeter = setTimeout(() => void takt(true), RUHE_MS);
  }

  function starten(): void {
    // Einmal an der Uhr vorbei: beim Öffnen zählt der frische Stand.
    void takt(true);
    window.addEventListener('online', () => void takt(true));
  }

  function alsEreignis(t: DavTermin): DeviceEvent {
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
      ...(klingelt && t.wecker ? { klingeltSelbst: true } : {}),
      native: {
        dav: { pfad: t.pfad, rid: t.rid },
        update: async (p: Parameters<DeviceEvent['native']['update']>[0]) => {
          const neu = alsFelder({
            title: p.title ?? t.title, notes: p.notes || null, location: p.location || null, allDay: p.allDay === true,
            start: new Date(p.startDate ?? t.start), end: new Date(p.endDate ?? t.end),
          });
          // Der Editor zeigt „Ohne Titel“; das ist kein Titel, den jemand vergeben hat.
          const felder = unterschied(t.title ? t : { ...t, title: 'Ohne Titel' }, neu);
          if (!(await abgleich.aendern(t.pfad, t.rid, felder))) throw new Fehlersatz(`Diesen Termin gibt es im ${name} nicht mehr.`);
          void takt(true);
        },
      } as Griff as unknown as DeviceEvent['native'],
    };
  }

  return {
    takt,
    starten,
    trennen: async (): Promise<boolean> => {
      await laeuft;
      return abgleich.trennen(rufe);
    },
    kennt: (kalender: string): boolean => stand.getState().kalender.some((k) => k.id === kalender),
    kalender: (): DeviceCalendar[] =>
      stand
        .getState()
        .kalender.filter((k) => !ausgeblendet().includes(k.id))
        .map((k) => ({ id: k.id, title: k.name, color: k.farbe ?? '#7E8C5C', allowsModifications: k.schreibbar, sourceName: herkunft })),
    liste: async (from: Date, to: Date): Promise<DeviceEvent[]> => (await abgleich.termine(from, to, ausgeblendet())).map(alsEreignis),
    neu: async (kalender: string, d: EventDraft): Promise<string> => {
      const id = await abgleich.anlegen(kalender, alsFelder(d));
      void takt(true);
      return id;
    },
    weg: async (ev: DeviceEvent): Promise<(() => Promise<void>) | null> => {
      const { pfad, rid } = (ev.native as unknown as Griff).dav;
      const zurueck = await abgleich.loeschen(pfad, rid);
      if (!zurueck) return null;
      void takt(true);
      return () => zurueck().then(() => void takt(true));
    },
    uebernehmen: async (kalender: string): ReturnType<DavAbgleich['uebernehmen']> => {
      const r = await abgleich.uebernehmen(kalender);
      void takt(true);
      return { ...r, zurueck: () => r.zurueck().then(() => void takt(true)) };
    },
  };
}
