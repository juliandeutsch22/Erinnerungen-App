// useVerweise.ts — wohin die Verknüpfungen im Text einer Notiz zeigen und wie
// ihr Ziel jetzt heißt.
import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { useNotes } from '@/data/noteQueries';
import { usePeople } from '@/data/personQueries';
import { useLists, useTasks } from '@/data/queries';
import { noteTitle } from '@/lib/noteLogic';
import { zielVon } from '@/lib/notizForm';
import { melde } from '@/lib/undo';
import { terminWeg } from '@/lib/terminWeg';

export function useVerweise() {
  const router = useRouter();
  const { data: notes } = useNotes();
  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const { data: people } = usePeople();

  const loese = useCallback(
    (ziel: string, titel: string): { titel: string; fehlt?: boolean } => {
      const z = zielVon(ziel);
      if (!z) return { titel, fehlt: true };
      const aus = <T,>(alle: T[] | undefined, name: (x: T) => string | null): { titel: string; fehlt?: boolean } => {
        // Noch nicht geladen ist nicht gelöscht.
        if (!alle) return { titel };
        for (const x of alle) {
          const n = name(x);
          if (n !== null) return { titel: n || titel };
        }
        return { titel, fehlt: true };
      };
      switch (z.art) {
        case 'notiz':
          return aus(notes, (n) => (n.id === z.id && n.deletedAt === null ? noteTitle(n.body) + (z.abschnitt ? ` › ${z.abschnitt}` : '') : null));
        case 'aufgabe':
          return aus(tasks, (t) => (t.id === z.id && !t.deletedAt ? t.title : null));
        case 'liste':
          return aus(lists, (l) => (l.id === z.id ? l.name : null));
        case 'person':
          return aus(people, (p) => (p.id === z.id ? p.name : null));
        // Termine liegen im Kalender; ihr Titel ist der vom Einfügen.
        case 'termin':
          return { titel };
      }
    },
    [notes, tasks, lists, people],
  );

  const oeffne = (ziel: string) => {
    const z = zielVon(ziel);
    if (!z || loese(ziel, '').fehlt) {
      melde('Das gibt es nicht mehr');
      return;
    }
    if (z.art === 'termin') router.push(terminWeg(z.id));
    else router.push(`/${z.art}/${encodeURIComponent(z.id)}${z.abschnitt ? `?abschnitt=${encodeURIComponent(z.abschnitt)}` : ''}` as never);
  };

  return { loese, oeffne };
}
