// useUebernehmen.ts — Vorschläge des Assistenten in den Bestand übernehmen, mit
// Weg zurück. Fünf Bildschirme (Zeile, Braindump, Woche, Sprechen, Chat) hatten
// dieselbe Verdrahtung je für sich, und nur einer davon konnte zurücknehmen.
import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { LIST_COLORS } from '@/components/listMeta';
import { DEFAULT_LIST_ID } from '@/data/ListRepository';
import { terminEntfernen, useCreateAssistantEvents, useTermineAuffrischen } from '@/data/calendarQueries';
import { useToggleEventPerson } from '@/data/eventPersonQueries';
import { buchungAnlegen, buchungenKey, buchungSchrittTun, haushaltStand } from '@/data/haushaltQueries';
import { ordnerLoeschen, useCreateFolder, useUpdateFolder } from '@/data/folderQueries';
import { getBuchungRepository, getEventPersonRepository, getFolderRepository, getNoteRepository } from '@/data/index';
import { useCreateNote, useUpdateNote } from '@/data/noteQueries';
import { useCreatePerson, useDeletePerson, usePeople, useUpdatePerson } from '@/data/personQueries';
import { useCompleteTask, useCreateList, useCreateTask, useDeleteList, useDeleteTask, useLists, useRestoreTask, useTasks, useUpdateList, useUpdateTask } from '@/data/queries';
import { tagAendern } from '@/data/tagQueries';
import { applyAssistantActions, type ApplyResult, type ApplyUndo, undoAppliedActions } from '@/lib/applyActions';
import type { AssistantAction } from '@/lib/assistant';
import { terminZumBezug, updateDeviceEvent } from '@/lib/deviceCalendar';
import { useUndo } from '@/lib/undo';
import { useToday } from '@/lib/useToday';
import { useSettings } from '@/theme/settings.store';

/** Woran Neues gehängt wird — der Ort, an dem man steht, ist der Kontext. */
export type Herkunft = {
  listId?: string | null;
  personId?: string | null;
  eventId?: string | null;
  taskId?: string | null;
  /** Ordner für neue Notizen. */
  folderId?: string | null;
};

const zahl = (n: number, eins: string, viele: string) => (n > 0 ? [`${n} ${n === 1 ? eins : viele}`] : []);

/** „2 Aufgaben, 1 Termin“ — leer, wenn nichts dabei war. */
export function uebernommenText(r: Omit<ApplyResult, 'rueckgaengig' | 'uebersprungen'>): string {
  return [
    ...zahl(r.projekte, 'Projekt', 'Projekte'),
    ...zahl(r.aenderungen, 'Änderung', 'Änderungen'),
    ...zahl(r.aufgaben, 'Aufgabe', 'Aufgaben'),
    ...zahl(r.termine, 'Termin', 'Termine'),
    ...zahl(r.notizen, 'Notiz', 'Notizen'),
    ...zahl(r.ordner, 'Ordner', 'Ordner'),
    ...zahl(r.buchungen, 'Eintrag im Haushaltsbuch', 'Einträge im Haushaltsbuch'),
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
  const updateList = useUpdateList();
  const updatePerson = useUpdatePerson();
  const deletePerson = useDeletePerson();
  const auffrischen = useTermineAuffrischen();
  const createFolder = useCreateFolder();
  const updateFolder = useUpdateFolder();
  const qc = useQueryClient();
  /** Direkt am Bestand geändert: danach zeigen alle Ansichten den neuen Stand. */
  const mitAuffrischen = (zurueck: () => Promise<void>) => {
    void qc.invalidateQueries();
    return async () => {
      await zurueck();
      void qc.invalidateQueries();
    };
  };

  const buchungenNeu = () => void qc.invalidateQueries({ queryKey: buchungenKey });
  const mitBuchungenNeu = (zurueck: () => Promise<void>) => {
    buchungenNeu();
    return async () => {
      await zurueck();
      buchungenNeu();
    };
  };

  const zuruecknehmen = (u: ApplyUndo) =>
    undoAppliedActions(u, {
      trashTask: (id) => deleteTask.mutateAsync(id),
      restoreTask: (id) => restoreTask.mutateAsync(id),
      updateTask: (id, patch) => updateTask.mutateAsync({ id, patch }),
      trashNote: (id) => updateNote.mutateAsync({ id, patch: { deletedAt: new Date().toISOString() } }),
      trashList: (id) => deleteList.mutateAsync(id),
    });

  const uebernehmen = async (a: AssistantAction, her: Herkunft) => {
    // Eine Liste, die es nicht mehr gibt, ist kein Ort — dann der Eingang.
    const listId = (lists ?? []).some((l) => l.id === her.listId) ? her.listId : null;
    const res = await applyAssistantActions(a, {
      haushalt: useSettings.getState().haushalt
        ? {
            stand: async () => (await haushaltStand())!,
            anlegen: async (n) => {
              const b = await buchungAnlegen(n);
              return mitBuchungenNeu(() => getBuchungRepository().remove(b.id));
            },
            aendern: async (b, s) => mitBuchungenNeu(await buchungSchrittTun(b, s)),
          }
        : undefined,
      buchungBezug: { listId: listId === DEFAULT_LIST_ID ? null : (listId ?? null), personId: her.personId ?? null, taskId: her.taskId ?? null },
      lists: lists ?? [],
      ordner: await getFolderRepository().getAll(),
      tasks: tasks ?? [],
      today,
      people: people ?? [],
      createList: (input) => createList.mutateAsync(input),
      createPerson: (input) => createPerson.mutateAsync(input),
      createTask: (input) => createTask.mutateAsync({ ...input, personId: input.personId ?? her.personId ?? null }),
      createNote: (n) =>
        createNote.mutateAsync({
          body: n.body,
          listId: n.listId ?? listId,
          personId: n.personId ?? her.personId,
          eventId: n.eventId ?? her.eventId,
          taskId: her.taskId,
          folderId: n.folderId ?? her.folderId,
        }),
      updateTask: (id, patch) => updateTask.mutateAsync({ id, patch }),
      completeTask: (t) => completeTask.mutateAsync(t),
      trashTask: (id) => deleteTask.mutateAsync(id),
      createEvents,
      linkEventPerson: (eventId, personId) => linkEventPerson.mutateAsync({ eventId, personId, dran: false }),
      colorAt: (i) => LIST_COLORS[i % LIST_COLORS.length],
      taskEventId: her.eventId ?? null,
      defaultListId: listId ?? undefined,
      beiFehler: zuruecknehmen,
      bestand: {
        findeTermin: terminZumBezug,
        updateTermin: async (ev, draft) => {
          await updateDeviceEvent(ev, draft);
          auffrischen();
        },
        entferneTermin: async (ev) => {
          const wieder = await terminEntfernen(ev);
          auffrischen();
          return async () => {
            await wieder();
            auffrischen();
          };
        },
        dabei: async (eventId) => (await getEventPersonRepository().getAll()).filter((l) => l.eventId === eventId).map((l) => l.personId),
        unlinkEventPerson: (eventId, personId) => linkEventPerson.mutateAsync({ eventId, personId, dran: true }),
        erinnern: (eventId, wert) => {
          const { terminErinnerungen, setTerminErinnerung } = useSettings.getState();
          setTerminErinnerung(eventId, wert);
          return terminErinnerungen[eventId];
        },
        getNote: async (id) => (await getNoteRepository().getAll()).find((n) => n.id === id) ?? null,
        updateNote: (id, patch) => updateNote.mutateAsync({ id, patch }),
        updateList: (id, patch) => updateList.mutateAsync({ id, patch }),
        trashList: (id) => deleteList.mutateAsync(id),
        updatePerson: (id, patch) => updatePerson.mutateAsync({ id, patch }),
        removePerson: (id) => deletePerson.mutateAsync(id),
        createFolder: ({ name, parentId, tags }) => createFolder.mutateAsync({ name, parentId, smart: tags ? { alle: true, tags } : null }),
        updateFolder: (id, patch) => updateFolder.mutateAsync({ id, patch }),
        deleteFolder: async (id, mitInhalt) => mitAuffrischen(await ordnerLoeschen(id, mitInhalt)),
        tagAendern: async (tag, neu) => mitAuffrischen(await tagAendern(tag, neu)),
      },
    });
    // Abhaken und Papierkorb merken sich je ihr eigenes Rückgängig — das stünde
    // für EINEN Schritt des Durchgangs da und böte das Falsche an.
    useUndo.getState().clear();

    const u = res.rueckgaengig;
    const etwas = Object.values(u).some((x) => x.length > 0);
    const text = uebernommenText(res);
    return {
      ...res,
      text,
      /** Der ganze Satz für die Quittung — auch was nicht ging, steht darin. */
      quittung: [text ? `${text} übernommen.` : 'Nichts übernommen.', ...res.uebersprungen].join(' '),
      /** Nimmt alles zurück und sagt, wie es ausging. */
      zurueck: etwas
        ? async () => {
            const hinweise = await zuruecknehmen(u);
            useUndo.getState().clear();
            return ['Zurückgenommen.', ...hinweise].join(' ');
          }
        : undefined,
    };
  };

  // Ein zweiter Tipp, während der erste noch schreibt, legte alles doppelt an.
  const laeuft = useRef<{ was: string; ergebnis: ReturnType<typeof uebernehmen> } | null>(null);
  return (a: AssistantAction, her: Herkunft = {}) => {
    const was = JSON.stringify(a);
    if (laeuft.current?.was === was) return laeuft.current.ergebnis;
    const ergebnis = uebernehmen(a, her).finally(() => {
      if (laeuft.current?.was === was) laeuft.current = null;
    });
    laeuft.current = { was, ergebnis };
    return ergebnis;
  };
}
