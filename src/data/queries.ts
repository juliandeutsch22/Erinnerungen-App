// queries.ts — TanStack-Query-Hooks über die Repositories. Eine Quelle
// (['tasks'] / ['lists']), alle Smart-Ansichten sind reine Ableitungen.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { todayStr } from '@/lib/dates';
import { angebotNachAbhaken } from '@/lib/haushaltAufgabe';
import { abhakstand, adoptOverdueToToday, istVonHandSortiert, mitNeuemDatum, resolveCompletion } from '@/lib/taskLogic';
import { rememberUndo } from '@/lib/undo';
import { getListRepository, getTaskRepository } from './index';
import { DEFAULT_LIST_ID } from './ListRepository';
import type { List, NewList, NewTask, Task } from './types';
import { newId } from './types';

export const queryKeys = {
  tasks: ['tasks'] as const,
  lists: ['lists'] as const,
  tasksTrash: ['tasks-trash'] as const,
  listsTrash: ['lists-trash'] as const,
};

// M4 hakt sich hier ein: nach jeder Datenänderung Notifications neu planen.
let onTasksChanged: (() => void) | null = null;
export function setOnTasksChanged(fn: (() => void) | null) {
  onTasksChanged = fn;
}
/** Auch Termine klingeln: calendarQueries.ts meldet ihre Änderungen hier. */
export const neuPlanen = (): void => onTasksChanged?.();

// Die Standard-Hooks liefern nur AKTIVE Einträge — der Papierkorb hat eigene
// Hooks. So bleibt jeder bestehende Konsument (Heute, Suche, Assistent, …)
// automatisch papierkorb-frei.
export function useLists() {
  return useQuery<List[]>({
    queryKey: queryKeys.lists,
    queryFn: async () => (await getListRepository().getAll()).filter((l) => !l.deletedAt),
  });
}

export function useTasks() {
  return useQuery<Task[]>({
    queryKey: queryKeys.tasks,
    queryFn: async () => (await getTaskRepository().getAll()).filter((t) => !t.deletedAt),
  });
}

/** Papierkorb: kürzlich gelöschte Aufgaben (ohne die einer gelöschten Liste —
 *  die hängen an ihrer Liste und kommen mit ihr zurück). */
export function useTrashedTasks() {
  return useQuery<Task[]>({
    queryKey: queryKeys.tasksTrash,
    queryFn: async () => {
      const [tasks, lists] = await Promise.all([getTaskRepository().getAll(), getListRepository().getAll()]);
      const trashedListStamps = new Map(lists.filter((l) => l.deletedAt).map((l) => [l.id, l.deletedAt]));
      return tasks.filter((t) => t.deletedAt && trashedListStamps.get(t.listId) !== t.deletedAt);
    },
  });
}

export function useTrashedLists() {
  return useQuery<List[]>({
    queryKey: queryKeys.listsTrash,
    queryFn: async () => (await getListRepository().getAll()).filter((l) => l.deletedAt),
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: queryKeys.tasks });
    void qc.invalidateQueries({ queryKey: queryKeys.lists });
    void qc.invalidateQueries({ queryKey: queryKeys.tasksTrash });
    void qc.invalidateQueries({ queryKey: queryKeys.listsTrash });
    onTasksChanged?.();
  };
}

export function useCreateTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: NewTask) => {
      const now = new Date();
      const task: Task = {
        id: newId(),
        listId: input.listId,
        title: input.title.trim(),
        note: input.note ?? null,
        dueDate: input.dueDate ?? null,
        dueTime: input.dueTime ?? null,
        rrule: input.rrule ?? null,
        rruleUntil: input.rruleUntil ?? null,
        startDate: input.startDate ?? null,
        expiresOn: input.expiresOn ?? null,
        evening: input.evening ?? false,
        waiting: input.waiting ?? false,
        waitingFor: input.waitingFor ?? null,
        personId: input.personId ?? null,
        flagged: input.flagged ?? false,
        eventId: input.eventId ?? null,
        completedAt: null,
        notificationId: null,
        tags: input.tags ?? [],
        subtasks: input.subtasks ?? [],
        createdAt: now.toISOString(),
        sort: now.getTime(),
      };
      await getTaskRepository().create(task);
      return task;
    },
    onSuccess: invalidate,
  });
}

export function useUpdateTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Omit<Task, 'id'>> }) => {
      const repo = getTaskRepository();
      // Ein neues Datum kann der alten Lebensspanne widersprechen.
      const da = patch.dueDate === undefined && patch.rrule === undefined ? undefined : (await repo.getAll()).find((t) => t.id === id);
      await repo.update(id, da ? mitNeuemDatum(da, patch) : patch);
    },
    onSuccess: invalidate,
  });
}

/** Abhaken: Wiederholung → dueDate wandert; sonst completedAt = jetzt. */
export function useCompleteTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (task: Task) => {
      const patch = resolveCompletion(task, todayStr());
      await getTaskRepository().update(task.id, patch);
      const weiter = await angebotNachAbhaken(task).catch(() => undefined);
      // Rückgängig stellt ALLES wieder her, was das Abhaken anfasst: bei einer
      // Wiederholung ist es ein Datums-Sprung samt frischen Schritten.
      rememberUndo('Abgehakt', async () => {
        await getTaskRepository().update(task.id, abhakstand(task));
        // Ohne das schreibt die Rücknahme zwar in den Bestand, aber die
        // Oberfläche zeigt weiter den alten Stand — invalidate() stößt auch
        // die Neuplanung der Erinnerungen an (onTasksChanged).
        invalidate();
      }, weiter);
    },
    onSuccess: invalidate,
  });
}

/** Erledigt → wieder offen (nur für Aufgaben ohne Wiederholung sinnvoll). */
export function useReopenTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => getTaskRepository().update(id, { completedAt: null }),
    onSuccess: invalidate,
  });
}

/** „Löschen" = Papierkorb (30 Tage) — endgültig löscht useDeleteTaskForever. */
export function useDeleteTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      await getTaskRepository().update(id, { deletedAt: new Date().toISOString(), notificationId: null });
      // Die Erinnerung wird nicht mitgesichert — sie wird nach jeder Änderung
      // ohnehin neu geplant (setOnTasksChanged in _layout).
      rememberUndo('In den Papierkorb gelegt', async () => {
        await getTaskRepository().update(id, { deletedAt: null });
        invalidate();
      });
    },
    onSuccess: invalidate,
  });
}

export function useRestoreTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const task = (await getTaskRepository().getAll()).find((t) => t.id === id);
      // Liegt die Liste selbst im Papierkorb (oder ist weg), käme die Aufgabe an
      // einem Ort zurück, den man nicht öffnen kann.
      const liste = (await getListRepository().getAll()).find((l) => l.id === task?.listId && !l.deletedAt);
      await getTaskRepository().update(id, liste ? { deletedAt: null } : { deletedAt: null, listId: DEFAULT_LIST_ID });
    },
    onSuccess: invalidate,
  });
}

export function useDeleteTaskForever() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => getTaskRepository().remove(id),
    onSuccess: invalidate,
  });
}

/** Auto-Übernahme: alle überfälligen Aufgaben auf heute holen (dueDate → heute). */
export function useAdoptOverdue() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (tasks: Task[]) => {
      const repo = getTaskRepository();
      const patches = adoptOverdueToToday(tasks, todayStr());
      // Vorher merken: das hier fasst ALLE überfälligen auf einmal an — ohne
      // Rückweg müsste man jedes Datum von Hand rekonstruieren.
      const vorher = patches.map(({ id }) => {
        const t = tasks.find((x) => x.id === id);
        return { id, patch: { dueDate: t?.dueDate ?? null, serienTag: t?.serienTag ?? null } };
      });
      for (const { id, patch } of patches) await repo.update(id, patch);
      if (patches.length > 0) {
        rememberUndo(patches.length === 1 ? 'Auf heute geholt' : `${patches.length} auf heute geholt`, async () => {
          for (const { id, patch } of vorher) await repo.update(id, patch);
          invalidate();
        });
      }
      return patches.length;
    },
    onSuccess: invalidate,
  });
}

/** Manuelle Reihenfolge festschreiben: sort nach der übergebenen id-Folge setzen. */
export function useReorderTasks() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (orderedIds: string[]) => {
      const repo = getTaskRepository();
      // Große Abstände lassen später Platz zum Einfügen ohne Rundungsprobleme.
      for (let i = 0; i < orderedIds.length; i++) {
        await repo.update(orderedIds[i], { sort: i * 1000 });
      }
    },
    onSuccess: invalidate,
  });
}

/** Zurück zur Reihenfolge nach Datum: `sort` wird wieder der Anlage-Zeitpunkt. */
export function useResetOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (tasks: Task[]) => {
      const repo = getTaskRepository();
      for (const t of tasks.filter(istVonHandSortiert)) await repo.update(t.id, { sort: Date.parse(t.createdAt) || Date.now() });
    },
    onSuccess: invalidate,
  });
}

export function useCreateList() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: NewList) => {
      const now = new Date();
      const list: List = {
        id: newId(),
        name: input.name.trim(),
        icon: input.icon,
        color: input.color,
        goal: input.goal ?? null,
        deadline: input.deadline ?? null,
        sort: now.getTime(),
        createdAt: now.toISOString(),
      };
      await getListRepository().create(list);
      return list;
    },
    onSuccess: invalidate,
  });
}

export function useUpdateList() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Omit<List, 'id'>> }) =>
      getListRepository().update(id, patch),
    onSuccess: invalidate,
  });
}

/** Projekt abschließen: es ruht danach — keine Deadline-Mahnung, kein Punkt im
 *  Kalender. Die Aufgaben darin bleiben unangetastet (auch offene). */
export function useCompleteList() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => getListRepository().update(id, { completedAt: new Date().toISOString() }),
    onSuccess: invalidate,
  });
}

/** Wieder aufnehmen. */
export function useReopenList() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => getListRepository().update(id, { completedAt: null }),
    onSuccess: invalidate,
  });
}

/** „Löschen" = Papierkorb: Liste UND ihre aktiven Aufgaben bekommen denselben
 *  Zeitstempel — beim Wiederherstellen kommen genau diese Aufgaben zurück. */
export function useDeleteList() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const stamp = new Date().toISOString();
      const taskRepo = getTaskRepository();
      const affected = (await taskRepo.getAll()).filter((t) => t.listId === id && !t.deletedAt);
      for (const t of affected) await taskRepo.update(t.id, { deletedAt: stamp, notificationId: null });
      await getListRepository().update(id, { deletedAt: stamp });
      const zurueck = async () => {
        await listeZurueckholen({ id, deletedAt: stamp });
        invalidate();
      };
      rememberUndo('Liste in den Papierkorb gelegt', zurueck);
      return zurueck;
    },
    onSuccess: invalidate,
  });
}

/** Nur die Aufgaben zurückholen, die MIT der Liste gelöscht wurden (gleicher
 *  Stempel) — vorher einzeln gelöschte bleiben im Papierkorb. */
async function listeZurueckholen(list: Pick<List, 'id' | 'deletedAt'>): Promise<void> {
  const taskRepo = getTaskRepository();
  const affected = (await taskRepo.getAll()).filter((t) => t.listId === list.id && t.deletedAt && t.deletedAt === list.deletedAt);
  for (const t of affected) await taskRepo.update(t.id, { deletedAt: null });
  await getListRepository().update(list.id, { deletedAt: null });
}

export function useRestoreList() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: listeZurueckholen,
    onSuccess: invalidate,
  });
}

/** Endgültig: entfernt die Liste samt ALLER ihrer Aufgaben. */
export function useDeleteListForever() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      await getTaskRepository().removeByList(id);
      await getListRepository().remove(id);
    },
    onSuccess: invalidate,
  });
}
