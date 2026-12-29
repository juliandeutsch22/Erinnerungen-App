// taskFilters.ts — reine Filter-Logik für gespeicherte Smart-Filter (Feature 5).
// Kombiniert Tags, Flagge und Zeitraum; testbar ohne UI/DB.
import type { Subtask, Task } from '@/data/types';
import { addDays } from '@/lib/dates';
import { byTimeThenCreation, isCurrent, isOpen, isOverdue } from '@/lib/taskLogic';

export type FilterRange = 'all' | 'today' | 'week' | 'overdue' | 'undated';

export type SavedFilter = {
  id: string;
  name: string;
  /** Aufgabe muss ALLE dieser Tags tragen (UND-Verknüpfung). */
  tags: string[];
  /** nur geflaggte. */
  flagged: boolean;
  range: FilterRange;
  /** erledigte einbeziehen? Standard: nur offene. */
  includeCompleted: boolean;
};

export function emptyFilter(): Omit<SavedFilter, 'id' | 'name'> {
  return { tags: [], flagged: false, range: 'all', includeCompleted: false };
}

function matchesRange(t: Task, range: FilterRange, today: string): boolean {
  switch (range) {
    case 'all':
      return true;
    case 'today':
      return t.dueDate !== null && t.dueDate <= today;
    case 'week':
      return t.dueDate !== null && t.dueDate <= addDays(today, 7);
    case 'overdue':
      return isOverdue(t, today);
    case 'undated':
      return t.dueDate === null;
  }
}

/** Offenes nach Datum und Uhrzeit, Undatiertes danach, zuletzt Erledigtes (neuestes oben). */
function nachFaelligkeit(a: Task, b: Task): number {
  if (isOpen(a) !== isOpen(b)) return isOpen(a) ? -1 : 1;
  if (!isOpen(a)) return a.completedAt! < b.completedAt! ? 1 : -1;
  if (a.dueDate !== b.dueDate) return a.dueDate === null ? 1 : b.dueDate === null ? -1 : a.dueDate < b.dueDate ? -1 : 1;
  return byTimeThenCreation(a, b);
}

/** Wendet einen Filter auf die Aufgabenliste an (reine Funktion). */
export function applyFilter(tasks: Task[], filter: Omit<SavedFilter, 'id' | 'name'>, today: string): Task[] {
  return tasks.filter((t) => {
    if (!filter.includeCompleted && !isOpen(t)) return false;
    // Ein Filter beantwortet, was JETZT dran ist - Schlummerndes und Verfallenes
    // gehoert nicht hinein.
    if (!isCurrent(t, today)) return false;
    if (filter.flagged && !t.flagged) return false;
    if (filter.tags.length > 0 && !filter.tags.every((tag) => t.tags.includes(tag))) return false;
    if (!matchesRange(t, filter.range, today)) return false;
    return true;
  }).sort(nachFaelligkeit);
}

/** Alle vergebenen Tags mit Häufigkeit, absteigend sortiert (für Vorschläge/Filter). */
export function tagCounts(tasks: Task[]): { tag: string; count: number }[] {
  const map = new Map<string, number>();
  for (const t of tasks) {
    for (const tag of t.tags) map.set(tag, (map.get(tag) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => (b.count - a.count) || a.tag.localeCompare(b.tag));
}

/** Fortschritt einer Checkliste. */
export function subtaskProgress(subtasks: Subtask[]): { done: number; total: number } {
  return { done: subtasks.filter((s) => s.done).length, total: subtasks.length };
}

/**
 * Volltext-Treffer für die Suche: Titel, Notiz, Tags und Unteraufgaben-Titel.
 * `q` wird bereits kleingeschrieben/getrimmt hereingereicht. Rein & testbar.
 */
export function taskMatchesQuery(task: Task, q: string): boolean {
  if (q.length === 0) return false;
  return (
    task.title.toLowerCase().includes(q) ||
    (task.note ?? '').toLowerCase().includes(q) ||
    task.tags.some((tag) => tag.toLowerCase().includes(q)) ||
    task.subtasks.some((s) => s.title.toLowerCase().includes(q))
  );
}

/**
 * WARUM ist die Filter-Ausbeute leer?
 *
 * „Passe die Kriterien an" war die alte Antwort — sie schiebt dem Nutzer die
 * Arbeit zu und sagt nicht, WELCHES der vier Kriterien alles wegräumt. Hier
 * wird jedes einzeln gelockert: hilft genau EINES, ist es der Schuldige und
 * wird benannt. Helfen mehrere oder keines, war es die Kombination — auch das
 * ist eine ehrliche Auskunft, nur eben eine andere.
 */
export type FilterFeld = 'tags' | 'flagged' | 'range' | 'erledigte';

export type FilterGrund =
  | { art: 'keine-aufgaben' }
  | { art: 'kriterium'; feld: FilterFeld }
  | { art: 'zusammen' };

type Kriterien = Omit<SavedFilter, 'id' | 'name'>;

/** Schränkt dieses Kriterium überhaupt ein? Ein unbenutztes kann nicht schuld sein. */
function schraenktEin(f: Kriterien, feld: FilterFeld): boolean {
  switch (feld) {
    case 'tags':
      return f.tags.length > 0;
    case 'flagged':
      return f.flagged;
    case 'range':
      return f.range !== 'all';
    case 'erledigte':
      return !f.includeCompleted;
  }
}

export function filterGrund(tasks: Task[], f: Kriterien, today: string): FilterGrund {
  if (tasks.length === 0) return { art: 'keine-aufgaben' };

  const gelockert: { feld: FilterFeld; ohne: Kriterien }[] = [
    { feld: 'tags', ohne: { ...f, tags: [] } },
    { feld: 'flagged', ohne: { ...f, flagged: false } },
    { feld: 'range', ohne: { ...f, range: 'all' } },
    { feld: 'erledigte', ohne: { ...f, includeCompleted: true } },
  ];
  const helfen = gelockert.filter((k) => schraenktEin(f, k.feld) && applyFilter(tasks, k.ohne, today).length > 0);
  return helfen.length === 1 ? { art: 'kriterium', feld: helfen[0].feld } : { art: 'zusammen' };
}
