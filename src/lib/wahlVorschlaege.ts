// wahlVorschlaege.ts — was „>>“, „@“ und „#“ beim Schreiben anbieten.
import type { List, Note, Person, Task } from '@/data/types';
import { noteTitle } from '@/lib/noteLogic';
import { abschnitte, type VerweisArt, zielText } from '@/lib/notizForm';
import { alleTags } from '@/lib/tags';
import type { Wahl } from '@/lib/notizWahl';

export type Vorschlag =
  | { art: VerweisArt; ziel: string; titel: string }
  | { art: 'tag'; tag: string }
  | { art: 'neueNotiz' | 'neueAufgabe'; titel: string };

const HOECHSTENS = 8;

type Umfeld = {
  notes: Note[];
  tasks: Task[];
  lists: List[];
  people: Person[];
  termine: { id: string; title: string }[];
  /** Die offene Notiz: auf sich selbst zeigt nur ein Abschnitt. */
  eigene: string;
};

export function vorschlaege(w: Wahl, u: Umfeld): Vorschlag[] {
  const q = w.q.trim().toLowerCase();
  if (w.art === 'tag') {
    return alleTags(u.notes, u.tasks)
      .filter((t) => t.tag.startsWith(q) && t.tag !== q)
      .slice(0, HOECHSTENS)
      .map(({ tag }) => ({ art: 'tag', tag }));
  }

  // Was vorne passt, steht vor dem, was irgendwo passt.
  const rang = (titel: string) => {
    const t = titel.toLowerCase();
    return t.startsWith(q) ? 0 : t.includes(` ${q}`) ? 1 : t.includes(q) ? 2 : -1;
  };
  type Treffer = { v: Vorschlag; rang: number };
  const passend = <T,>(alle: T[], art: VerweisArt, id: (x: T) => string, titel: (x: T) => string): Treffer[] =>
    alle
      .map((x) => ({ v: { art, ziel: zielText({ art, id: id(x) }), titel: titel(x) } as Vorschlag, rang: rang(titel(x)) }))
      .filter((x) => x.rang >= 0)
      .sort((a, b) => a.rang - b.rang);

  const da = u.notes.filter((n) => n.deletedAt === null && n.body.trim());
  const notizen = passend(da.filter((n) => n.id !== u.eigene), 'notiz', (n) => n.id, (n) => noteTitle(n.body));
  let treffer: Treffer[];
  if (w.art === 'notiz') {
    const teile: Treffer[] = !q
      ? []
      : da.flatMap((n) => {
          const name = noteTitle(n.body);
          return abschnitte(n.body)
            .filter((a) => a !== name && (`${name}/${a}`.toLowerCase().includes(q) || a.toLowerCase().includes(q)))
            .map((a) => ({ v: { art: 'notiz' as const, ziel: zielText({ art: 'notiz', id: n.id, abschnitt: a }), titel: `${name} › ${a}` }, rang: 3 }));
        });
    treffer = [...notizen, ...teile];
  } else {
    const gruppen = [
      passend(u.people, 'person', (p) => p.id, (p) => p.name),
      passend(u.termine, 'termin', (t) => t.id, (t) => t.title),
      passend(u.tasks.filter((t) => !t.deletedAt && t.completedAt === null), 'aufgabe', (t) => t.id, (t) => t.title),
      passend(u.lists.filter((l) => !l.deletedAt), 'liste', (l) => l.id, (l) => l.name),
      notizen,
    ];
    // Ohne Suchwort von jedem etwas, mit Suchwort das Beste zuerst.
    treffer = q ? gruppen.flat().sort((a, b) => a.rang - b.rang) : gruppen.flatMap((g) => g.slice(0, 2));
  }
  const out = treffer.slice(0, HOECHSTENS).map((x) => x.v);
  const name = w.q.trim();
  if (name.length >= 2 && !out.some((v) => 'ziel' in v && v.titel.toLowerCase() === q)) {
    out.push({ art: 'neueNotiz', titel: name });
    if (w.art === 'alles') out.push({ art: 'neueAufgabe', titel: name });
  }
  return out;
}
