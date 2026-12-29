// zusammenfuehren.ts — zwei Geräte haben denselben Text geändert.
import { dreiWege } from '@/lib/dreiWege';

/** Gleicher Inhalt? Die Reihenfolge der Schlüssel zählt nicht: Postgres
 *  sortiert sie beim Ablegen um. */
export function gleich(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const kx = Object.keys(x).filter((k) => x[k] !== undefined);
  const ky = Object.keys(y).filter((k) => y[k] !== undefined);
  return kx.length === ky.length && kx.every((k) => gleich(x[k], y[k]));
}

/** Felder, in denen jemand schreibt. Überall sonst gewinnt die letzte Änderung;
 *  hier ginge damit ein ganzer Absatz verloren. */
const FLIESSTEXT: Record<string, readonly string[]> = {
  notes: ['body'],
  tasks: ['note'],
  journal: ['text'],
  people: ['note'],
  lists: ['goal'],
  events: ['notes'],
  buchungen: ['notiz'],
  einstellungen: ['assistantMemory'],
};
export const istFliesstext = (ablage: string, feld: string): boolean => FLIESSTEXT[ablage]?.includes(feld) ?? false;

/** Beide Fassungen behalten. Enthält eine die andere schon, genügt sie. Mit dem
 *  letzten gemeinsamen Stand (`basis`) kommen Änderungen an verschiedenen Stellen
 *  still zusammen; nebeneinander stehen nur zwei Fassungen DERSELBEN Zeile. */
export function beideTexte(meiner: string, anderer: string, basis?: unknown): string {
  const zusammen = typeof basis === 'string' ? dreiWege(basis, meiner, anderer) : null;
  if (zusammen !== null) return zusammen;
  if (anderer.trim() === '' || meiner.includes(anderer)) return meiner;
  if (meiner.trim() === '' || anderer.includes(meiner)) return anderer;
  return `${meiner}\n\n— Fassung vom anderen Gerät —\n${anderer}`;
}
