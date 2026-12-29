// google.web.ts — Google-Kalender in der Web-App, hinter denselben Formen wie
// EventKit am iPhone. Holen und Lesen stehen in googleAbos.ts.
import type { DeviceCalendar, DeviceEvent } from '@/lib/deviceCalendar';
import { Fehlersatz } from '@/lib/fehlersatz';
import { useSettings } from '@/theme/settings.store';

import { googleDazu, googleEntfernen, googleRunde, googleTermine, type GoogleRufen } from './googleAbos';
import { googleFarbe, useGoogle } from './googleTyp';
import { rufen } from './server.web';

const rufe: GoogleRufen = (daten) => rufen('google', daten);
/** Dieselbe Liste wie beim iPhone-Kalender: Kennungen, die nirgends stehen sollen. */
const ausgeblendet = () => useSettings.getState().icloudAus;

/** Sind mehrere Tabs offen, spricht immer nur einer mit Google. */
const allein = <T,>(tun: () => Promise<T>): Promise<T> => (navigator.locks ? (navigator.locks.request('stoa-google', tun) as Promise<T>) : tun());

const RUHE_MS = 4.5 * 60_000;
let zuletzt = 0;
let laeuft: Promise<void> | null = null;
let nochmal = false;

/** `sofort`: gerade geöffnet, verbunden oder danach gefragt. */
export async function googleTakt(sofort = false): Promise<void> {
  if (laeuft) {
    // Gerade verbunden, während eine Runde lief: die kennt den Neuen noch nicht.
    nochmal = nochmal || sofort;
    return laeuft;
  }
  if (!sofort && Date.now() - zuletzt < RUHE_MS) return;
  zuletzt = Date.now();
  laeuft = (async () => {
    do {
      nochmal = false;
      await allein(() => googleRunde(rufe)).catch(() => {});
    } while (nochmal);
  })();
  await laeuft;
  laeuft = null;
}
export function googleStarten(): void {
  void googleTakt(true);
  window.addEventListener('online', () => void googleTakt(true));
}

export async function googleVerbinden(adresse: string): Promise<string | null> {
  const fehler = await allein(() => googleDazu(rufe, adresse));
  if (!fehler) void googleTakt(true);
  return fehler;
}
export const googleTrennen = (id: string): Promise<boolean> => allein(() => googleEntfernen(rufe, id));

export const googleKalender = (): DeviceCalendar[] =>
  useGoogle
    .getState()
    .kalender.map((k, i) => ({ id: k.id, title: k.name, color: googleFarbe(i), allowsModifications: false, sourceName: 'Google' }))
    .filter((k) => !ausgeblendet().includes(k.id));

const nurLesen = async (): Promise<never> => {
  throw new Fehlersatz('Google-Termine lassen sich in Stoa nur lesen.');
};

export async function googleListe(from: Date, to: Date): Promise<DeviceEvent[]> {
  return (await googleTermine(from, to, ausgeblendet())).map((t) => ({
    key: t.key,
    id: t.uid,
    calendarId: t.kalender,
    title: t.title || 'Ohne Titel',
    notes: t.notes,
    location: t.location,
    allDay: t.allDay,
    start: t.start,
    end: t.end,
    recurring: t.rid !== null,
    native: { update: nurLesen, delete: nurLesen } as unknown as DeviceEvent['native'],
  }));
}
