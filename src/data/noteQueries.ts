// noteQueries.ts — TanStack-Query-Hooks für Notizen. Eine Quelle (['notes']),
// alle Ableitungen (pro Aufgabe/Termin, Suche) sind reine In-Memory-Filter.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { deleteStoredDocument } from '@/lib/documents';
import { deleteStoredPhoto } from '@/lib/photos';
import { anhangVon } from '@/lib/ordnerLogic';

import { getDocumentRepository, getNoteRepository, getPhotoRepository } from './index';
import type { Note } from './types';
import { newId } from './types';

export const notesKey = ['notes'] as const;

export function useNotes() {
  return useQuery<Note[]>({ queryKey: notesKey, queryFn: () => getNoteRepository().getAll() });
}

function useInvalidateNotes() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: notesKey });
}

/** Legt eine (meist leere) Notiz an und liefert sie zurück — der Editor
 *  übernimmt ab da (iOS-Verhalten: erst anlegen, dann schreiben). */
export function useCreateNote() {
  const invalidate = useInvalidateNotes();
  return useMutation({
    mutationFn: async (input: { body?: string; taskId?: string | null; eventId?: string | null; listId?: string | null; personId?: string | null; folderId?: string | null }) => {
      const now = new Date().toISOString();
      const note: Note = {
        id: newId(),
        body: input.body ?? '',
        taskId: input.taskId ?? null,
        eventId: input.eventId ?? null,
        listId: input.listId ?? null,
        personId: input.personId ?? null,
        folderId: input.folderId ?? null,
        pinned: false,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await getNoteRepository().create(note);
      return note;
    },
    onSuccess: invalidate,
  });
}

/** Autosave aus dem Editor: aktualisiert body (und updatedAt). */
export function useUpdateNote() {
  const invalidate = useInvalidateNotes();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Omit<Note, 'id' | 'createdAt'>> }) => {
      // „Zuletzt bearbeitet" nur bei inhaltlichen Änderungen stempeln —
      // Anheften/Verknüpfen/Papierkorb sollen die Sortierung nicht anfassen.
      const stamped = 'body' in patch ? { ...patch, updatedAt: new Date().toISOString() } : patch;
      await getNoteRepository().update(id, stamped);
    },
    onSuccess: invalidate,
  });
}

export function useDeleteNote() {
  const invalidate = useInvalidateNotes();
  return useMutation({
    // Endgültig weg: dann auch, was daran hing.
    mutationFn: async (id: string) => {
      await getNoteRepository().remove(id);
      for (const f of await getPhotoRepository().getForEvent(anhangVon(id))) {
        await getPhotoRepository().remove(f.id);
        deleteStoredPhoto(f.uri);
      }
      for (const d of await getDocumentRepository().getAll()) {
        if (d.eventId !== anhangVon(id)) continue;
        await getDocumentRepository().remove(d.id);
        deleteStoredDocument(d.uri);
      }
    },
    onSuccess: invalidate,
  });
}
