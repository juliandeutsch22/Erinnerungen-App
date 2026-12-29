// NotizWahl.tsx — die Auswahl, die sich bei „>>“, „@“ und „#“ über den Werkzeugen
// öffnet. Ohne Bewegung: sie ändert sich mit jedem Buchstaben.
import { CalendarDays, Hash, ListTodo, List as ListenZeichen, type LucideIcon, NotebookPen, Plus, UserRound } from 'lucide-react-native';
import React, { type Ref, useImperativeHandle, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { useDeviceEvents } from '@/data/calendarQueries';
import { useNotes } from '@/data/noteQueries';
import { usePeople } from '@/data/personQueries';
import { useLists, useTasks } from '@/data/queries';
import { addDays } from '@/lib/dates';
import { kalenderOhneFrage } from '@/lib/deviceCalendar';
import type { Wahl } from '@/lib/notizWahl';
import { useToday } from '@/lib/useToday';
import { vorschlaege, type Vorschlag } from '@/lib/wahlVorschlaege';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

import { ohneFokus } from './NotizLeiste';

const ZEICHEN: Record<Vorschlag['art'], LucideIcon> = {
  notiz: NotebookPen, person: UserRound, aufgabe: ListTodo, liste: ListenZeichen, termin: CalendarDays, tag: Hash, neueNotiz: Plus, neueAufgabe: Plus,
};
const beschriftet = (v: Vorschlag): string =>
  v.art === 'tag' ? v.tag : v.art === 'neueNotiz' ? `Neue Notiz „${v.titel}“` : v.art === 'neueAufgabe' ? `Neue Aufgabe „${v.titel}“` : v.titel;

export type NotizWahlGriff = { taste: (t: 'ArrowUp' | 'ArrowDown' | 'Enter' | 'Escape') => boolean };

export function NotizWahl({ ref, wahl, noteId, onWahl }: { ref?: Ref<NotizWahlGriff>; wahl: Wahl; noteId: string; onWahl: (v: Vorschlag) => void }) {
  const colors = useColors();
  const today = useToday();
  const { data: notes } = useNotes();
  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const { data: people } = usePeople();
  const { data: events } = useDeviceEvents(addDays(today, -7), addDays(today, 60), kalenderOhneFrage && wahl.art === 'alles');

  const alle = useMemo(() => {
    const einmal = new Map((events ?? []).map((e) => [e.id, { id: e.id, title: e.title }]));
    return vorschlaege(wahl, { notes: notes ?? [], tasks: tasks ?? [], lists: lists ?? [], people: people ?? [], termine: [...einmal.values()], eigene: noteId });
  }, [wahl, notes, tasks, lists, people, events, noteId]);

  // Enter nimmt nur, was wirklich gemeint ist: bei einem Tag oder etwas Neuem
  // erst, wenn man mit den Pfeilen hingeht.
  const von = wahl.art === 'tag' || !alle[0] || alle[0].art === 'neueNotiz' || !wahl.q ? -1 : 0;
  const [gewaehlt, setGewaehlt] = useState<{ q: string; i: number }>({ q: wahl.q, i: von });
  const i = gewaehlt.q === wahl.q ? Math.min(gewaehlt.i, alle.length - 1) : von;

  useImperativeHandle(ref, () => ({
    taste(t) {
      if (alle.length === 0) return false;
      if (t === 'Escape') return true;
      if (t === 'Enter') {
        if (i < 0) return false;
        onWahl(alle[i]);
        return true;
      }
      const n = t === 'ArrowDown' ? i + 1 : i - 1;
      setGewaehlt({ q: wahl.q, i: n < 0 ? alle.length - 1 : n % alle.length });
      return true;
    },
  }));

  if (alle.length === 0) return null;
  return (
    <View
      {...ohneFokus}
      style={{ marginHorizontal: Spacing.md, marginTop: Spacing.sm, maxHeight: 176, borderRadius: R.lg, borderWidth: 1, borderColor: colors.border2, backgroundColor: colors.bg2, overflow: 'hidden' }}
    >
      <ScrollView keyboardShouldPersistTaps="always">
        {alle.map((v, k) => {
          const Icon = ZEICHEN[v.art];
          return (
            <PressableScale
              key={`${v.art}:${'ziel' in v ? v.ziel : 'tag' in v ? v.tag : v.titel}`}
              accessibilityLabel={beschriftet(v)}
              accessibilityState={{ selected: k === i }}
              onPress={() => onWahl(v)}
              pressedScale={0.99}
              style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44, paddingHorizontal: Spacing.md, backgroundColor: k === i ? colors.auswahl : 'transparent' }}
            >
              <Icon size={16} color={v.art.startsWith('neue') ? colors.teal : colors.text3} strokeWidth={2} />
              <Type variant="body" tone={v.art.startsWith('neue') ? 'teal' : 'text'} numberOfLines={1} style={{ flex: 1 }}>{beschriftet(v)}</Type>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}
