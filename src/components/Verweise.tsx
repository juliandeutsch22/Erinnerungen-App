// Verweise.tsx — woran eine Notiz oder ein Chat hängt: Ordner, Liste, Person, Aufgabe,
// Notiz, Termin. Antippen führt hin; nur das ✕ löst (früher löste der ganze
// Chip, und wer nachsehen wollte, verlor die Verknüpfung).
import { useRouter } from 'expo-router';
import { CalendarDays, Folder, ListTodo, NotebookPen, UserRound, X } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { useTermin } from '@/data/calendarQueries';
import { useFolders } from '@/data/folderQueries';
import { useNotes } from '@/data/noteQueries';
import { usePeople } from '@/data/personQueries';
import { useLists, useTasks } from '@/data/queries';
import { hapticSelect } from '@/lib/haptics';
import { noteTitle } from '@/lib/noteLogic';
import { rememberUndo } from '@/lib/undo';
import { terminWeg } from '@/lib/verlassen';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';
import { useListenTon } from '@/theme/useListenTon';

export type Bezuege = {
  folderId?: string | null;
  listId?: string | null;
  personId?: string | null;
  taskId?: string | null;
  noteId?: string | null;
  eventId?: string | null;
};
type Feld = keyof Bezuege;

export function Verweise({
  bezuege,
  onAendern,
  vorOeffnen,
}: {
  bezuege: Bezuege;
  /** Schreibt genau die Felder im Patch. */
  onAendern: (patch: Bezuege) => void;
  /** Läuft vor dem Wechsel (Ungesichertes schreiben). */
  vorOeffnen?: () => void;
}) {
  const colors = useColors();
  const ton = useListenTon();
  const router = useRouter();
  const { data: lists } = useLists();
  const { data: people } = usePeople();
  const { data: tasks } = useTasks();
  const { data: notes } = useNotes();
  const { data: folders } = useFolders();
  const termin = useTermin(bezuege.eventId);

  const ordner = (folders ?? []).find((f) => f.id === bezuege.folderId);
  const liste = (lists ?? []).find((l) => l.id === bezuege.listId);
  const person = (people ?? []).find((p) => p.id === bezuege.personId);
  const aufgabe = (tasks ?? []).find((t) => t.id === bezuege.taskId && !t.deletedAt);
  const notiz = (notes ?? []).find((n) => n.id === bezuege.noteId && !n.deletedAt);

  const alle: { feld: Feld; name: string; symbol: React.ReactNode; weg: string }[] = [];
  if (ordner)
    alle.push({ feld: 'folderId', name: ordner.name, symbol: <Folder size={13} color={colors.text2} strokeWidth={2} />, weg: `/ordner/${ordner.id}` });
  if (liste)
    alle.push({
      feld: 'listId',
      name: liste.name,
      symbol: <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: ton(liste.color) }} />,
      weg: `/liste/${liste.id}`,
    });
  if (person)
    alle.push({ feld: 'personId', name: person.name, symbol: <UserRound size={13} color={colors.text2} strokeWidth={2} />, weg: `/person/${person.id}` });
  if (aufgabe)
    alle.push({ feld: 'taskId', name: aufgabe.title, symbol: <ListTodo size={13} color={colors.text2} strokeWidth={2} />, weg: `/aufgabe/${aufgabe.id}` });
  if (notiz)
    alle.push({ feld: 'noteId', name: noteTitle(notiz.body), symbol: <NotebookPen size={13} color={colors.text2} strokeWidth={2} />, weg: `/notiz/${notiz.id}` });
  if (termin.data)
    alle.push({ feld: 'eventId', name: termin.data.title, symbol: <CalendarDays size={13} color={colors.text2} strokeWidth={2} />, weg: terminWeg(termin.data.id) });
  if (alle.length === 0) return null;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingTop: Spacing.xs }}>
      {alle.map((v) => (
        <View
          key={v.feld}
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 36, borderRadius: R.md, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border2 }}
        >
          <PressableScale
            accessibilityLabel={`„${v.name}" öffnen`}
            onPress={() => {
              hapticSelect();
              vorOeffnen?.();
              router.push(v.weg as never);
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, paddingLeft: Spacing.sm + 2, paddingRight: 2 }}
          >
            {v.symbol}
            <Type variant="caption" tone="text2" numberOfLines={1} style={{ maxWidth: 160 }}>{v.name}</Type>
          </PressableScale>
          <PressableScale
            accessibilityLabel={`Verknüpfung mit „${v.name}" lösen`}
            onPress={() => {
              hapticSelect();
              const vorher = bezuege[v.feld];
              onAendern({ [v.feld]: null });
              rememberUndo(`Von „${v.name}" gelöst`, () => onAendern({ [v.feld]: vorher }));
            }}
            style={{ minHeight: 36, justifyContent: 'center', paddingLeft: Spacing.xs, paddingRight: Spacing.sm + 2 }}
          >
            <X size={12} color={colors.text3} strokeWidth={2.2} />
          </PressableScale>
        </View>
      ))}
    </View>
  );
}
