// zeileVerlauf.ts — das Gedächtnis der EINEN Zeile, streng begrenzt.
//
// Bis v1.58 war jede Anfrage ein Einzelschuss: „Verschieb den Zahnarzt" →
// „welchen, du hast zwei?" konnte der Assistent gar nicht fragen, weil die
// Antwort darauf ihn ohne jeden Zusammenhang erreicht hätte. Das war die
// letzte offene Lücke von „Eine Zeile für alles".
//
// Es ist BEWUSST kein Chat geworden. Ein Chat hat einen Verlauf, den man
// pflegt, wiederfindet, löscht — dafür gibt es den Chat-Bildschirm. Hier geht
// es um eine RUNDE: man fragt nach, bekommt eine Antwort, und wenn die Karte
// zugeht, ist die Runde vorbei. Deshalb:
//
//  · Der Verlauf lebt im LAUF (`assistantRun`), nicht im Bildschirm und nicht
//    auf der Platte. Schließen der Karte oder „Übernehmen" räumt ihn mit weg.
//  · Er ist auf `VERLAUF_MAX` Runden gedeckelt. Was älter ist, fällt hinten
//    raus — sonst wächst jede Nachfrage die Wartezeit und das Kontingent.
//  · Bilder gehen NIE in den Verlauf. Sie gelten für genau die eine Anfrage,
//    zu der sie angehängt wurden (siehe `assistantImage.ts`).
import type { ChatMessage } from '@/data/types';
import { kartenHinweis, kartenText } from '@/lib/assistant';

/** Eine abgeschlossene Runde: was gefragt wurde, was zurückkam und was auf der
 *  Karte stand (samt dem, was der Nutzer daran geändert hat). */
export type Wechsel = { frage: string; antwort: string; karte?: string };

/**
 * Wie viele Runden mitgehen. Drei ist die Grenze, ab der es ein Gespräch wäre
 * und kein Nachhaken mehr — und drei reichen für den Fall, für den es das gibt
 * („welchen?" → „den beim Zahnarzt" → „und den Termin auch verschieben?").
 */
export const VERLAUF_MAX = 3;

/**
 * Die Nachrichtenkette für die nächste Anfrage: die letzten Runden, dann die
 * neue Frage. Die IDs sind Attrappen — `askAssistant` benutzt nur `role` und
 * `content`, und ein Lauf der Zeile legt bewusst keinen Chat an.
 */
export function verlaufNachrichten(verlauf: Wechsel[], neueFrage: string): ChatMessage[] {
  const jetzt = new Date().toISOString();
  const bau = (role: 'user' | 'assistant', content: string, i: number): ChatMessage => ({
    id: `zeile-${i}`,
    chatId: 'zeile',
    role,
    content,
    createdAt: jetzt,
  });

  const gekappt = verlauf.slice(-VERLAUF_MAX);
  const nachrichten: ChatMessage[] = [];
  // Was auf der Karte stand, gehört VOR die nächste Frage, nicht in die Antwort:
  // stünde es dort, schriebe das Modell es nach, statt eine Karte zu zeigen.
  let karte = '';
  for (const [i, w] of gekappt.entries()) {
    nachrichten.push(bau('user', karte + w.frage, i * 2));
    nachrichten.push(bau('assistant', w.antwort || 'Hier ist mein Vorschlag.', i * 2 + 1));
    karte = w.karte ? `${kartenHinweis(w.karte)}\n\n` : '';
  }
  nachrichten.push(bau('user', karte + neueFrage, gekappt.length * 2));
  return nachrichten;
}

/**
 * Den Verlauf um die gerade beendete Runde ergänzen — und dabei kappen.
 *
 * Eine Runde ohne Antwort wird NICHT aufgenommen: ein leerer Assistenten-Zug
 * im Verlauf verwirrt das Modell mehr, als er hilft.
 */
export function verlaufErweitern(
  bisher: Wechsel[],
  frage: string,
  antwort: string,
  vorschlaege: { titel: string; unter?: string; art: string }[] = [],
): Wechsel[] {
  const karte = kartenText(vorschlaege);
  if (frage.trim().length === 0 || (antwort.trim().length === 0 && !karte)) return bisher.slice(-VERLAUF_MAX);
  return [...bisher, { frage: frage.trim(), antwort: antwort.trim(), ...(karte ? { karte } : {}) }].slice(-VERLAUF_MAX);
}
