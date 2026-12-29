// noteQueries.ts — TanStack-Query-Hooks für Notizen. Eine Quelle (['notes']),
// alle Ableitungen (pro Aufgabe/Termin, Suche) sind reine In-Memory-Filter.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { deleteStoredDocument } from '@/lib/documents';
import { deleteStoredPhoto } from '@/lib/photos';
import { rememberUndo } from '@/lib/undo';
import { mitAufgabenStand } from '@/lib/notizForm';
import { anhangVon } from '@/lib/ordnerLogic';

import { getDocumentRepository, getNoteRepository, getPhotoRepository } from './index';
import { useTasks } from './queries';
import type { Note, Task } from './types';
import { newId } from './types';

export const notesKey = ['notes'] as const;

// Jede Zeile einer Liste fragt nach den Notizen: gerechnet wird je Stand einmal.
const abgeleitet = new WeakMap<Note[], WeakMap<Task[], Note[]>>();

/** Ein Punkt, der eine Aufgabe ist, hat genau dann seinen Haken, wenn die Aufgabe
 *  erledigt ist — egal, wo sie abgehakt wurde. */
export function mitStand(notes: Note[], tasks: Task[]): Note[] {
  const je = abgeleitet.get(notes) ?? new WeakMap<Task[], Note[]>();
  abgeleitet.set(notes, je);
  let out = je.get(tasks);
  if (!out) {
    const stand = new Map(tasks.map((t) => [t.id, t.completedAt !== null]));
    out = notes.map((n) => {
      const body = mitAufgabenStand(n.body, (id) => stand.get(id));
      return body === n.body ? n : { ...n, body };
    });
    if (out.every((n, i) => n === notes[i])) out = notes;
    je.set(tasks, out);
  }
  return out;
}

export const notesQuery = { queryKey: notesKey, queryFn: (): Promise<Note[]> => getNoteRepository().getAll() };

export function useNotes() {
  const q = useQuery(notesQuery);
  const { data: tasks } = useTasks();
  return {
    data: q.data && tasks ? mitStand(q.data, tasks) : q.data,
    isLoading: q.isLoading,
    // Erst beim Lesen: wer es nicht braucht, zeichnet nicht bei jedem Nachsehen neu.
    get isFetching() {
      return q.isFetching;
    },
  };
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
    mutationFn: async (input: { body?: string; taskId?: string | null; eventId?: string | null; listId?: string | null; personId?: string | null; folderId?: string | null; pinned?: boolean }) => {
      const now = new Date().toISOString();
      const note: Note = {
        id: newId(),
        body: input.body ?? '',
        taskId: input.taskId ?? null,
        eventId: input.eventId ?? null,
        listId: input.listId ?? null,
        personId: input.personId ?? null,
        folderId: input.folderId ?? null,
        pinned: input.pinned ?? false,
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

/** Mehrere auf einmal ändern (verschieben, anheften, löschen) — ein Schritt, der
 *  sich als Ganzes zurücknehmen lässt, wenn `label` ihn benennt. */
export function useNotizenAendern() {
  const invalidate = useInvalidateNotes();
  return useMutation({
    mutationFn: async ({ ids, patch, label }: { ids: string[]; patch: Partial<Pick<Note, 'folderId' | 'pinned' | 'deletedAt' | 'listId' | 'personId'>>; label?: string }) => {
      const repo = getNoteRepository();
      const vorher = (await repo.getAll()).filter((n) => ids.includes(n.id));
      for (const n of vorher) await repo.update(n.id, patch);
      if (label) rememberUndo(label, async () => {
        for (const n of vorher) await repo.update(n.id, Object.fromEntries(Object.keys(patch).map((k) => [k, n[k as keyof Note] ?? null])) as Partial<Note>);
        invalidate();
      });
    },
    onSuccess: invalidate,
  });
}

export function useDeleteNote() {
  const qc = useQueryClient();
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
    onSuccess: () => {
      invalidate();
      void qc.invalidateQueries({ queryKey: ['photos'] });
      void qc.invalidateQueries({ queryKey: ['event-documents'] });
    },
  });
}
