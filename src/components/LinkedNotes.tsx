// LinkedNotes.tsx — „Notizen"-Sektion in Aufgaben-, Termin- und Projekt-Ansicht:
// verknüpfte Notizen auflisten (Tippen öffnet den Vollbild-Editor) und
// direkt eine neue Notiz mit Verknüpfung anlegen.
import { useRouter } from 'expo-router';
import { AtSign, ChevronRight, NotebookPen, Plus } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { useCreateNote, useNotes } from '@/data/noteQueries';
import { hapticSuccess } from '@/lib/haptics';
import type { Note } from '@/data/types';
import { noteTitle } from '@/lib/noteLogic';
import { erwaehnt, type VerweisArt } from '@/lib/notizForm';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

/** Notizen, deren Text darauf verweist. */
export function useErwaehnungen(ziel: { art: VerweisArt; id: string } | null): Note[] {
  const { data: notes } = useNotes();
  const [art, id] = [ziel?.art, ziel?.id];
  return useMemo(() => (art && id ? (notes ?? []).filter((n) => n.deletedAt === null && erwaehnt(n.body, { art, id })) : []), [notes, art, id]);
}

export function ErwaehntZeilen({ notes, onOeffnen }: { notes: Note[]; onOeffnen: (id: string) => void }) {
  const colors = useColors();
  return notes.map((n) => (
    <PressableScale
      key={n.id}
      accessibilityLabel={`Notiz „${noteTitle(n.body)}“ öffnen, erwähnt das`}
      onPress={() => onOeffnen(n.id)}
      pressedScale={0.99}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs + 2 }}
    >
      <AtSign size={16} color={colors.text3} strokeWidth={2} />
      <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{noteTitle(n.body)}</Type>
      <Type variant="caption" tone="text3">erwähnt</Type>
      <ChevronRight size={15} color={colors.text3} strokeWidth={2} />
    </PressableScale>
  ));
}

export function LinkedNotes({
  taskId,
  eventId,
  listId,
  personId,
  onNavigate,
}: {
  taskId?: string;
  eventId?: string;
  /** Zugehörige Liste/Projekt (siehe `Note.listId`). */
  listId?: string;
  personId?: string;
  /** Wird vor dem Navigieren gerufen (Sheet schließen). */
  onNavigate: () => void;
}) {
  const colors = useColors();
  const router = useRouter();
  const { data: notes } = useNotes();
  const createNote = useCreateNote();

  const linked = useMemo(
    () =>
      (notes ?? []).filter(
        (n) =>
          n.deletedAt === null &&
          ((taskId ? n.taskId === taskId : false) ||
            (eventId ? n.eventId === eventId : false) ||
            (listId ? n.listId === listId : false) ||
            (personId ? n.personId === personId : false)),
      ),
    [notes, taskId, eventId, listId, personId],
  );

  // Was sie im Text nennt, gehört auch dazu.
  const nennen = useErwaehnungen(
    taskId ? { art: 'aufgabe', id: taskId } : eventId ? { art: 'termin', id: eventId } : listId ? { art: 'liste', id: listId } : personId ? { art: 'person', id: personId } : null,
  ).filter((n) => !linked.includes(n));

  const openNote = (id: string) => {
    onNavigate();
    router.push(`/notiz/${id}`);
  };

  const addNote = () => {
    hapticSuccess();
    createNote.mutate(
      { taskId: taskId ?? null, eventId: eventId ?? null, listId: listId ?? null, personId: personId ?? null },
      { onSuccess: (note) => openNote(note.id) },
    );
  };

  return (
    <View style={{ gap: Spacing.xs }}>
      <Type variant="eyebrow" tone="text3">Notizen</Type>
      {linked.map((n) => (
        <PressableScale
          key={n.id}
          accessibilityLabel={`Notiz „${noteTitle(n.body)}" öffnen`}
          onPress={() => openNote(n.id)}
          pressedScale={0.99}
          style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs + 2 }}
        >
          <NotebookPen size={16} color={colors.text3} strokeWidth={2} />
          <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{noteTitle(n.body)}</Type>
          <ChevronRight size={15} color={colors.text3} strokeWidth={2} />
        </PressableScale>
      ))}
      <ErwaehntZeilen notes={nennen} onOeffnen={openNote} />
      <PressableScale
        accessibilityLabel="Neue Notiz anlegen"
        onPress={addNote}
        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs + 2 }}
      >
        <View style={{ width: 16, alignItems: 'center' }}>
          <Plus size={16} color={colors.teal} strokeWidth={2.2} />
        </View>
        <Type variant="label" tone="teal">Neue Notiz</Type>
      </PressableScale>
    </View>
  );
}
