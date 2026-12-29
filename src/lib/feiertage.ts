// feiertage.ts — die gesetzlichen Feiertage in Österreich (§ 7 Arbeitsruhegesetz).
// Ausgerechnet statt geholt: das geht ohne Netz und für jedes Jahr. Der Karfreitag
// gehört seit 2019 nicht mehr dazu.
import { addDays } from './dates';

const FEST: readonly [string, string][] = [
  ['01-01', 'Neujahr'],
  ['01-06', 'Heilige Drei Könige'],
  ['05-01', 'Staatsfeiertag'],
  ['08-15', 'Mariä Himmelfahrt'],
  ['10-26', 'Nationalfeiertag'],
  ['11-01', 'Allerheiligen'],
  ['12-08', 'Mariä Empfängnis'],
  ['12-25', 'Christtag'],
  ['12-26', 'Stefanitag'],
];
/** Tage nach dem Ostersonntag. */
const NACH_OSTERN: readonly [number, string][] = [
  [1, 'Ostermontag'],
  [39, 'Christi Himmelfahrt'],
  [50, 'Pfingstmontag'],
  [60, 'Fronleichnam'],
];

/** Der Ostersonntag im gregorianischen Kalender (Verfahren von Meeus/Butcher). */
export function ostersonntag(jahr: number): string {
  const a = jahr % 19;
  const b = Math.floor(jahr / 100);
  const c = jahr % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${jahr}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

const jahre = new Map<number, Map<string, string>>();
function imJahr(jahr: number): Map<string, string> {
  let da = jahre.get(jahr);
  if (!da) {
    const ostern = ostersonntag(jahr);
    const tage = [...FEST.map(([t, name]) => [`${jahr}-${t}`, name] as const), ...NACH_OSTERN.map(([n, name]) => [addDays(ostern, n), name] as const)];
    da = new Map();
    // Fällt Christi Himmelfahrt auf den 1. Mai, heißt der Tag nach beidem.
    for (const [tag, name] of tage.sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) da.set(tag, da.has(tag) ? `${da.get(tag)}, ${name}` : name);
    jahre.set(jahr, da);
  }
  return da;
}

/** Der Name des Feiertags an diesem Tag ('YYYY-MM-DD'), sonst null. */
export const feiertagAm = (tag: string): string | null => imJahr(Number(tag.slice(0, 4))).get(tag) ?? null;

/** Die nächsten Feiertage ab diesem Tag (er selbst zählt mit). */
export function naechsteFeiertage(ab: string, zahl: number): { tag: string; name: string }[] {
  const aus: { tag: string; name: string }[] = [];
  for (let j = Number(ab.slice(0, 4)); aus.length < zahl; j += 1) {
    for (const [tag, name] of imJahr(j)) if (tag >= ab && aus.length < zahl) aus.push({ tag, name });
  }
  return aus;
}

/** Für die Suche: „pfingst“ findet den nächsten Pfingstmontag, „Feiertag“ alle. */
export function feiertageSuchen(frage: string, ab: string): { tag: string; name: string }[] {
  const q = frage.trim().toLowerCase();
  if (q.length < 2) return [];
  const kommende = naechsteFeiertage(ab, FEST.length + NACH_OSTERN.length);
  return q.length >= 5 && 'feiertage'.startsWith(q) ? kommende : kommende.filter((f) => f.name.toLowerCase().includes(q));
}
