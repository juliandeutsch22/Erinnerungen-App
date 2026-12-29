// tags.ts — Tags gelten überall gleich: an Aufgaben und im Text der Notizen.
import type { Note, Task } from '@/data/types';
import { tagsVon } from '@/lib/notizForm';

// Notizen sind unveränderlich; ihre Tags werden je Fassung einmal gelesen.
const gelesen = new WeakMap<Note, string[]>();
export function notizTags(n: Note): string[] {
  let t = gelesen.get(n);
  if (!t) gelesen.set(n, (t = tagsVon(n.body)));
  return t;
}

/** Wie oft jeder Tag vorkommt, der häufigste zuerst. */
export function alleTags(notes: Note[], tasks: Task[] = []): { tag: string; zahl: number }[] {
  const m = new Map<string, number>();
  const zaehl = (t: string) => void m.set(t, (m.get(t) ?? 0) + 1);
  for (const n of notes) if (n.deletedAt === null) notizTags(n).forEach(zaehl);
  for (const t of tasks) if (!t.deletedAt) (t.tags ?? []).forEach(zaehl);
  return [...m].map(([tag, zahl]) => ({ tag, zahl })).sort((a, b) => b.zahl - a.zahl || a.tag.localeCompare(b.tag, 'de'));
}
