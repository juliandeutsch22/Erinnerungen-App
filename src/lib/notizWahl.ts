// notizWahl.ts — was beim Schreiben eine Auswahl öffnet: „>>“ für eine Notiz
// (mit „/“ dahinter für einen ihrer Abschnitte), „@“ für alles, „#“ für einen Tag.
export type WahlArt = 'notiz' | 'alles' | 'tag';
/** `laenge`: so viele Zeichen vor dem Cursor ersetzt die Wahl. */
export type Wahl = { art: WahlArt; q: string; laenge: number };

// Ein Leerzeichen direkt danach heißt: das Zeichen war so gemeint.
const REGELN: [WahlArt, RegExp][] = [
  ['notiz', /(?:^|\s)>>((?:\S.{0,60})?)$/u],
  ['alles', /(?:^|[\s(])@((?:\S[^@]{0,40})?)$/u],
  ['tag', /(?:^|[\s(])#([\p{L}\p{N}_-]{0,40})$/u],
];

/** `vor`: die Zeile bis zum Cursor. */
export function wahlIn(vor: string): Wahl | null {
  for (const [art, re] of REGELN) {
    const m = re.exec(vor);
    if (m) return { art, q: m[1], laenge: m[1].length + (art === 'notiz' ? 2 : 1) };
  }
  return null;
}
