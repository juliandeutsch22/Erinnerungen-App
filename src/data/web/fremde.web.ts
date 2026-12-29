// fremde.web.ts — alle verbundenen Kalender der Web-App hinter einer Tür: iPhone
// (iCloud), Google mit Anmeldung, Google nur zum Lesen.
import type { DeviceCalendar, DeviceEvent, EventDraft } from '@/lib/deviceCalendar';
import { Fehlersatz } from '@/lib/fehlersatz';
import { useSettings } from '@/theme/settings.store';

import type { DavAbgleich } from './davAbgleich';
import { ausgeblendet } from './davKalender.web';
import { type DavKalender, vorgabe } from './davTyp';
import { googleKalender, googleListe } from './google.web';
import { googleKonto } from './googleKonto.web';
import { useGoogleKonto } from './googleKontoTyp';
import { icloud } from './icloud.web';
import { useIcloud } from './icloudTyp';
import { meldeFremdes } from './idb';

/** Zum Ändern; der iPhone-Kalender zuerst. */
const BEIDE = [icloud, googleKonto];
const fuer = (kalender: string) => {
  const da = BEIDE.find((k) => k.kennt(kalender));
  if (!da) throw new Fehlersatz('Dieser Kalender lässt sich in Stoa nicht ändern.');
  return da;
};

export const fremdeKalender = (): DeviceCalendar[] => [...BEIDE.flatMap((k) => k.kalender()), ...googleKalender()];
export async function fremdeListe(from: Date, to: Date): Promise<DeviceEvent[]> {
  const da = (await Promise.all([...BEIDE.map((k) => k.liste(from, to)), googleListe(from, to)])).flat();
  // Dieselbe Einladung kann bei Apple und bei Google liegen.
  const belegt = new Set<string>();
  return da.map((e) => {
    let { key } = e;
    while (belegt.has(key)) key += '+';
    belegt.add(key);
    return key === e.key ? e : { ...e, key };
  });
}
export const fremdNeu = async (kalender: string, d: EventDraft): Promise<string | null> => fuer(kalender).neu(kalender, d);
export const fremdWeg = async (ev: DeviceEvent): Promise<(() => Promise<void>) | null> => fuer(ev.calendarId).weg(ev);

// ─── Wohin Neues kommt ──────────────────────────────────────────────────────

export function zielVon(alle: DavKalender[], gewaehlt: string, aus: readonly string[]): string | null {
  if (gewaehlt === 'stoa') return null;
  const da = alle.filter((k) => !aus.includes(k.id));
  return da.some((k) => k.id === gewaehlt && k.schreibbar) ? gewaehlt : vorgabe(da);
}
export const neuesKommtIn = (): string | null =>
  zielVon([...useIcloud.getState().kalender, ...useGoogleKonto.getState().kalender], useSettings.getState().neueTermineIn, ausgeblendet());

export function neuesNach(ziel: string): void {
  useSettings.setState({ neueTermineIn: ziel });
  meldeFremdes();
}
/** Ein ausgeblendeter Kalender bleibt abgeglichen, er steht nur nirgends. */
export function kalenderZeigen(id: string, an: boolean): void {
  useSettings.setState((s) => ({ icloudAus: an ? s.icloudAus.filter((x) => x !== id) : [...s.icloudAus, id] }));
  meldeFremdes();
}

/** Bringt Stoas eigene Termine dorthin, wo auch Neues hinkommt. */
export async function alleHinueber(): ReturnType<DavAbgleich['uebernehmen']> {
  const ziel = neuesKommtIn();
  return ziel ? fuer(ziel).uebernehmen(ziel) : { zahl: 0, zurueck: async () => {} };
}
