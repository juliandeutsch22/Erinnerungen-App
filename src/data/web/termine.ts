// termine.ts — der Kalender der Web-App.
//
// Auf dem iPhone gehören Termine dem Gerätekalender (EventKit). Einen
// Gerätekalender gibt es im Browser nicht — ohne eigene Ablage wäre der ganze
// Kalender-Tab leer und „Zahnarzt morgen 10 Uhr" ließe sich nicht als Termin
// festhalten. Hier führt Stoa deshalb EINEN eigenen Kalender. Ist der iPhone-
// Kalender verbunden (icloud.web.ts), steht er daneben.
import { newId } from '../types';
import type { EventDocument } from '../DocumentRepository';
import type { EventPerson } from '../EventPersonRepository';
import type { EventPhoto } from '../PhotoRepository';
import { aendere, alle, ersetze, flicke, hole, loesche, nurHier, schreibe } from './idb';
import { dateiLoeschen } from './dateien';

export const WEB_KALENDER_ID = 'stoa-web';

/** Zeiten als ISO, damit dieselbe Form auch ins Backup passt. */
export type WebTermin = {
  id: string;
  title: string;
  notes: string | null;
  location: string | null;
  allDay: boolean;
  start: string;
  end: string;
  /** Kennung der Serie im iPhone-Kalender. An ihr hängen Fotos, Notizen und
   *  Personen; die Instanz selbst braucht eine eigene `id`. */
  serie?: string;
};

export const alleTermine = (): Promise<WebTermin[]> => alle<WebTermin>('events');

/** Berührt der Termin das Fenster? Ein Ende genau am Anfang zählt nicht (das
 *  Ende ganztägiger Termine ist exklusiv). */
export function imFenster(t: WebTermin, from: Date, to: Date): boolean {
  const start = Date.parse(t.start);
  const end = Date.parse(t.end);
  return start <= to.getTime() && (end > from.getTime() || start >= from.getTime());
}

export async function termineImFenster(from: Date, to: Date): Promise<WebTermin[]> {
  return (await alleTermine()).filter((t) => imFenster(t, from, to)).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export async function terminAnlegen(t: Omit<WebTermin, 'id'>): Promise<string> {
  const id = newId();
  await schreibe('events', [{ ...t, id }]);
  return id;
}

export const terminAendern = (id: string, patch: Partial<Omit<WebTermin, 'id'>>) =>
  flicke<WebTermin>('events', id, patch);

/**
 * Löscht den Termin samt Dokumenten und Personen-Verknüpfungen und gibt den Weg
 * zurück mit. Auf dem iPhone wartet dafür eine Schonfrist (EventKit-IDs flackern
 * beim Sync); hier ist das Löschen eindeutig gewollt. Fotos bleiben — sie
 * gehören dem Rückblick.
 *
 * Die DATEIEN der Dokumente gehen erst beim nächsten Aufräumen: sie lägen sonst
 * schon nicht mehr im Konto, wenn jemand „Rückgängig“ tippt.
 */
export async function terminLoeschen(zeile: string): Promise<() => Promise<void>> {
  const alle = await alleTermine();
  const termin = alle.find((t) => t.id === zeile);
  const id = termin?.serie ?? zeile;
  await loesche('events', zeile);
  // Andere Termine derselben Serie teilen sich die Anhänge — dann bleiben sie.
  const anhaenge = alle.some((t) => t.id !== zeile && t.serie === id) ? null : await anhaengeLoesen(id);
  return async () => {
    if (termin) await schreibe('events', [termin]);
    await anhaenge?.();
  };
}

/** Löst Personen und Dokumente eines Termins und gibt den Weg zurück mit. */
export async function anhaengeLoesen(id: string): Promise<() => Promise<void>> {
  let personen: EventPerson[] = [];
  let dokumente: EventDocument[] = [];
  await aendere<EventPerson>('eventPeople', (da) => {
    personen = da.filter((l) => l.eventId === id);
    return { loeschen: personen.map((l) => l.id) };
  });
  await aendere<EventDocument>('documents', (da) => {
    dokumente = da.filter((d) => d.eventId === id);
    return { loeschen: dokumente.map((d) => d.id) };
  });
  if (dokumente.length > 0) await merkeAbfall(dokumente.map((d) => d.uri));
  return async () => {
    if (personen.length > 0) await aendere<EventPerson>('eventPeople', () => ({ schreiben: personen }));
    if (dokumente.length > 0) await aendere<EventDocument>('documents', () => ({ schreiben: dokumente }));
  };
}

type Abfall = { id: 'dateiabfall'; uris: { uri: string; seit: number }[] };
const ABFALL_RUHE_MS = 5 * 60_000;
const abfall = async (): Promise<Abfall['uris']> => (await hole<Abfall>('meta', 'dateiabfall'))?.uris ?? [];
const setzeAbfall = (uris: Abfall['uris']) => nurHier('meta', { id: 'dateiabfall', uris } as Abfall);

export async function merkeAbfall(uris: string[]): Promise<void> {
  await setzeAbfall([...(await abfall()), ...uris.map((uri) => ({ uri, seit: Date.now() }))]);
}

/** Dateien gelöschter Termine, Dokumente und Fotos entsorgen — außer denen, die
 *  wieder irgendwo hängen, weil das Löschen zurückgenommen wurde. */
export async function abfallEntsorgen(now = Date.now()): Promise<void> {
  const liste = await abfall();
  const reif = liste.filter((x) => now - x.seit >= ABFALL_RUHE_MS);
  if (reif.length === 0) return;
  const gebraucht = new Set([...(await alle<EventDocument>('documents')), ...(await alle<EventPhoto>('photos'))].map((d) => d.uri));
  for (const { uri } of reif) if (!gebraucht.has(uri)) await dateiLoeschen(uri);
  await setzeAbfall((await abfall()).filter((x) => !reif.some((r) => r.uri === x.uri)));
}

export const termineErsetzen = (termine: WebTermin[]) => ersetze('events', termine);
