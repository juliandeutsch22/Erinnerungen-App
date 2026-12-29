// abende.ts — ein Tag, eine Abendbetrachtung: auch über mehrere Geräte hinweg.
import type { JournalEntry } from '../JournalRepository';
import { aendere } from './idb';
import { beideTexte } from './zusammenfuehren';

/** Zwei Geräte haben am selben Tag offline eine Abendbetrachtung begonnen. Ein
 *  Tag hat genau eine — beide Texte kommen in dieselbe, auf jedem Gerät gleich. */
export async function abendeOhneDoppelte(): Promise<void> {
  await aendere<JournalEntry>('journal', (da) => {
    const schreiben: JournalEntry[] = [];
    const loeschen: string[] = [];
    const nachTag = new Map<string, JournalEntry[]>();
    for (const e of da) nachTag.set(e.date, [...(nachTag.get(e.date) ?? []), e]);
    for (const tag of nachTag.values()) {
      if (tag.length < 2) continue;
      const [erster, ...rest] = tag.sort((a, b) => (a.id < b.id ? -1 : 1));
      const lebend = tag.filter((e) => !e.deletedAt);
      schreiben.push({
        ...erster,
        text: (lebend.length > 0 ? lebend : tag).map((e) => e.text).reduce((a, b) => beideTexte(a, b)),
        deletedAt: lebend.length > 0 ? null : erster.deletedAt,
        updatedAt: tag.map((e) => e.updatedAt).sort().at(-1) as string,
      });
      loeschen.push(...rest.map((e) => e.id));
    }
    return { schreiben, loeschen };
  });
}
