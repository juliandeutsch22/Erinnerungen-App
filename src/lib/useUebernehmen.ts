// useUebernehmen.ts — Vorschläge des Assistenten in den Bestand übernehmen, mit
// Weg zurück. Fünf Bildschirme (Zeile, Braindump, Woche, Sprechen, Chat) hatten
// dieselbe Verdrahtung je für sich, und nur einer davon konnte zurücknehmen.
import { LIST_COLORS } from '@/components/listMeta';
import { useCreateAssistantEvents } from '@/data/calendarQueries';
import { useToggleEventPerson } from '@/data/eventPersonQueries';
import { useCreateNote, useUpdateNote } from '@/data/noteQueries';
import { useCreatePerson, usePeople } from '@/data/personQueries';
import { useCompleteTask, useCreateList, useCreateTask, useDeleteList, useDeleteTask, useLists, useRestoreTask, useTasks, useUpdateTask } from '@/data/queries';
import { applyAssistantActions, type ApplyResult, undoAppliedActions } from '@/lib/applyActions';
import type { AssistantAction } from '@/lib/assistant';
import { useUndo } from '@/lib/undo';
import { useToday } from '@/lib/useToday';

/** Woran Neues gehängt wird — der Ort, an dem man steht, ist der Kontext. */
export type Herkunft = {
  listId?: string | null;
  personId?: string | null;
  eventId?: string | null;
  taskId?: string | null;
};

const zahl = (n: number, eins: string, viele: string) => (n > 0 ? [`${n} ${n === 1 ? eins : viele}`] : []);

/** „2 Aufgaben, 1 Termin“ — leer, wenn nichts dabei war. */
export function uebernommenText(r: Omit<ApplyResult, 'rueckgaengig'>): string {
  return [
    ...zahl(r.projekte, 'Projekt', 'Projekte'),
    ...zahl(r.aenderungen, 'Änderung', 'Änderungen'),
    ...zahl(r.aufgaben, 'Aufgabe', 'Aufgaben'),
    ...zahl(r.termine, 'Termin', 'Termine'),
    ...zahl(r.notizen, 'Notiz', 'Notizen'),
  ].join(', ');
}

export function useUebernehmen() {
  const today = useToday();
  const { data: lists } = useLists();
  const { data: tasks } = useTasks();
  const { data: people } = usePeople();
  const createTask = useCreateTask();
  const createList = useCreateList();
  const createNote = useCreateNote();
  const createPerson = useCreatePerson();
  const updateTask = useUpdateTask();
  const completeTask = useCompleteTask();
  const deleteTask = useDeleteTask();
  const restoreTask = useRestoreTask();
  const updateNote = useUpdateNote();
  const deleteList = useDeleteList();
  const createEvents = useCreateAssistantEvents();
  const linkEventPerson = useToggleEventPerson();

  return async (a: AssistantAction, her: Herkunft = {}) => {
    // Eine Liste, die es nicht mehr gibt, ist kein Ort — dann der Eingang.
    const listId = (lists ?? []).some((l) => l.id === her.listId) ? her.listId : null;
    const res = await applyAssistantActions(a, {
      lists: lists ?? [],
      tasks: tasks ?? [],
      today,
      people: people ?? [],
      createList: (input) => createList.mutateAsync(input),
      createPerson: (input) => createPerson.mutateAsync(input),
      createTask: (input) => createTask.mutateAsync({ ...input, personId: input.personId ?? her.personId ?? null }),
      createNote: (body) =>
        createNote.mutateAsync({ body, listId, personId: her.personId, eventId: her.eventId, taskId: her.taskId }),
      updateTask: (id, patch) => updateTask.mutateAsync({ id, patch }),
      completeTask: (t) => completeTask.mutateAsync(t),
      trashTask: (id) => deleteTask.mutateAsync(id),
      createEvents,
      linkEventPerson: (eventId, personId) => linkEventPerson.mutateAsync({ eventId, personId, dran: false }),
      colorAt: (i) => LIST_COLORS[i % LIST_COLORS.length],
      taskEventId: her.eventId ?? null,
      defaultListId: listId ?? undefined,
    });
    // Abhaken und Papierkorb merken sich je ihr eigenes Rückgängig — das stünde
    // für EINEN Schritt des Durchgangs da und böte das Falsche an.
    useUndo.getState().clear();

    const u = res.rueckgaengig;
    const etwas = u.aufgaben.length + u.notizen.length + u.listen.length + u.aenderungen.length + u.entsorgt.length + u.abgehakt.length > 0;
    const zurueck = async () => {
      await undoAppliedActions(u, {
        trashTask: (id) => deleteTask.mutateAsync(id),
        restoreTask: (id) => restoreTask.mutateAsync(id),
        updateTask: (id, patch) => updateTask.mutateAsync({ id, patch }),
        trashNote: (id) => updateNote.mutateAsync({ id, patch: { deletedAt: new Date().toISOString() } }),
        trashList: (id) => deleteList.mutateAsync(id),
      });
      useUndo.getState().clear();
    };
    return { ...res, text: uebernommenText(res), zurueck: etwas ? zurueck : undefined };
  };
}

/** Termine liegen im Kalender und bleiben beim Zurücknehmen stehen. */
export const zurueckgenommen = (termine: number) =>
  termine > 0 ? 'Zurückgenommen — Termine bleiben im Kalender.' : 'Zurückgenommen.';
