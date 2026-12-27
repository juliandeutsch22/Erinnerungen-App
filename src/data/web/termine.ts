// termine.ts — der Kalender der Web-App.
//
// Auf dem iPhone gehören Termine dem Gerätekalender (EventKit). Einen
// Gerätekalender gibt es im Browser nicht — ohne eigene Ablage wäre der ganze
// Kalender-Tab leer und „Zahnarzt morgen 10 Uhr" ließe sich nicht als Termin
// festhalten. Hier führt Stoa deshalb EINEN eigenen Kalender.
import { newId } from '../types';
import type { EventDocument } from '../DocumentRepository';
import type { EventPerson } from '../EventPersonRepository';
import { aendere, alle, ersetze, flicke, loesche, schreibe } from './idb';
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
 * Löscht den Termin samt Dokumenten und Personen-Verknüpfungen. Auf dem iPhone
 * wartet dafür eine Schonfrist (EventKit-IDs flackern beim Sync); hier ist das
 * Löschen eindeutig gewollt. Fotos bleiben — sie gehören dem Rückblick.
 */
export async function terminLoeschen(zeile: string): Promise<void> {
  const alle = await alleTermine();
  const id = alle.find((t) => t.id === zeile)?.serie ?? zeile;
  await loesche('events', zeile);
  // Andere Termine derselben Serie teilen sich die Anhänge — dann bleiben sie.
  if (alle.some((t) => t.id !== zeile && t.serie === id)) return;
  await aendere<EventPerson>('eventPeople', (da) => ({
    loeschen: da.filter((l) => l.eventId === id).map((l) => l.id),
  }));
  let uris: string[] = [];
  await aendere<EventDocument>('documents', (da) => {
    const weg = da.filter((d) => d.eventId === id);
    uris = weg.map((d) => d.uri);
    return { loeschen: weg.map((d) => d.id) };
  });
  for (const uri of uris) await dateiLoeschen(uri);
}

export const termineErsetzen = (termine: WebTermin[]) => ersetze('events', termine);
