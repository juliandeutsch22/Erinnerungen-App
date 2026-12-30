// calendarQueries.ts — TanStack-Query-Hooks über den Gerätekalender (EventKit).
// Events werden pro sichtbarem Zeitfenster geladen; Mutationen invalidieren alles.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { eventPeopleKey } from '@/data/eventPersonQueries';
import { getChatRepository, getDocumentRepository, getEventPersonRepository, getNoteRepository, getPhotoRepository, getTaskRepository } from '@/data/index';
import { neuPlanen, queryKeys } from '@/data/queries';

import {
  type AssistantEventInput,
  createAssistantEvent,
  createDeviceEvent,
  deleteDeviceEvent,
  deviceCalendarAvailable,
  type DeviceEvent,
  type EventDraft,
  findeTermin,
  getEventCalendars,
  listDeviceEvents,
  updateDeviceEvent,
} from '@/lib/deviceCalendar';
import type { Task } from '@/data/types';
import { toDateStr } from '@/lib/dates';
import { mitNeuemDatum } from '@/lib/taskLogic';
import { verweisUmhaengen } from '@/lib/notizForm';
import { ausMinuten, type Vorlauf } from '@/lib/terminErinnerung';
import { rememberUndo } from '@/lib/undo';
import { useSettings } from '@/theme/settings.store';

export const calendarKeys = {
  calendars: ['deviceCalendars'] as const,
  events: (from: string, to: string) => ['deviceEvents', from, to] as const,
};

export function useDeviceCalendars(enabled: boolean) {
  return useQuery({
    queryKey: calendarKeys.calendars,
    queryFn: getEventCalendars,
    enabled: enabled && deviceCalendarAvailable,
    staleTime: 60_000,
  });
}

/** Termine im Fenster [fromDay..toDay] (lokale 'YYYY-MM-DD'-Grenzen, inklusiv). */
export function useDeviceEvents(fromDay: string, toDay: string, enabled: boolean) {
  return useQuery({
    queryKey: calendarKeys.events(fromDay, toDay),
    queryFn: () => {
      const [fy, fm, fd] = fromDay.split('-').map(Number);
      const [ty, tm, td] = toDay.split('-').map(Number);
      return listDeviceEvents(new Date(fy, fm - 1, fd, 0, 0, 0), new Date(ty, tm - 1, td, 23, 59, 59));
    },
    enabled: enabled && deviceCalendarAvailable,
    staleTime: 15_000,
    // Beim Blättern bleibt stehen, was da war, bis das neue Fenster geladen ist.
    placeholderData: keepPreviousData,
  });
}

/** EIN Termin über seine Kennung. `null` = gibt es nicht (oder kein Zugriff).
 *  Der Schlüssel beginnt wie die Fenster, damit jede Änderung ihn mit auffrischt. */
export function useTermin(id: string | null | undefined, tag?: string) {
  return useQuery({
    queryKey: ['deviceEvents', 'einer', id ?? '', tag ?? ''],
    queryFn: () => findeTermin(id!, tag),
    enabled: !!id && deviceCalendarAvailable,
    staleTime: 15_000,
  });
}

function useInvalidateEvents() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['deviceEvents'] });
    void qc.invalidateQueries({ queryKey: calendarKeys.calendars });
    neuPlanen();
  };
}

/**
 * Legt einen Termin an — und hängt gleich die gewählten Personen daran.
 *
 * Warum das Verknüpfen HIER steckt und nicht beim Aufrufer: der Editor schließt
 * sich, sobald man „Sichern" tippt. Ein `onSuccess`, das man `mutate()`
 * mitgibt, läuft dann nicht mehr — TanStack Query ruft es nur, solange der
 * Beobachter noch Zuhörer hat (`mutationObserver`: `#mutateOptions &&
 * hasListeners()`), und die verliert er beim Ausbauen der Komponente. Die
 * Personen waren damit still verloren: ausgewählt, gespeichert, weg. In der
 * `mutationFn` läuft es unabhängig davon zu Ende.
 */
export function useCreateEvent() {
  const invalidate = useInvalidateEvents();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      calendarId,
      draft,
      personIds,
      erinnerung,
      taskId,
    }: {
      calendarId: string;
      draft: EventDraft;
      /** Wer ist dabei — nur beim ANLEGEN nötig, danach hat der Termin eine ID. */
      personIds?: string[];
      /** Fehlt sie, gilt die Vorgabe. */
      erinnerung?: Vorlauf;
      /** Diese Aufgabe kommt in den Kalender: sie hängt danach am Termin und wandert auf seinen Tag. */
      taskId?: string;
    }) => {
      const eventId = await createDeviceEvent(calendarId, draft);
      // Ohne ID gibt es nichts zum Anhängen (Web, oder Kalender verweigert).
      if (eventId) for (const personId of personIds ?? []) await getEventPersonRepository().link(eventId, personId);
      if (eventId && erinnerung !== undefined) useSettings.getState().setTerminErinnerung(eventId, erinnerung);
      const task = eventId && taskId ? (await getTaskRepository().getAll()).find((t) => t.id === taskId) : undefined;
      if (eventId && task) {
        // Eine Uhrzeit, die sie schon hatte, folgt dem Termin; eine neue bekommt
        // sie nicht — sonst meldeten sich beide.
        const uhr = draft.allDay ? null : `${String(draft.start.getHours()).padStart(2, '0')}:${String(draft.start.getMinutes()).padStart(2, '0')}`;
        const patch = mitNeuemDatum(task, { eventId, dueDate: toDateStr(draft.start), dueTime: task.dueTime ? uhr : null, evening: false });
        const vorher = Object.fromEntries(Object.keys(patch).map((k) => [k, task[k as keyof Task]])) as Partial<Task>;
        await getTaskRepository().update(task.id, patch);
        neuPlanen();
        rememberUndo('Im Kalender eingetragen', async () => {
          const termin = await findeTermin(eventId);
          if (termin) await terminEntfernen(termin);
          await getTaskRepository().update(task.id, vorher);
          neuPlanen();
          invalidate();
          void qc.invalidateQueries({ queryKey: queryKeys.tasks });
        });
      }
      return eventId;
    },
    onSuccess: () => {
      invalidate();
      void qc.invalidateQueries({ queryKey: queryKeys.tasks });
      void qc.invalidateQueries({ queryKey: eventPeopleKey });
    },
  });
}

/** Legt mehrere Assistenten-Termine im Gerätekalender an; gibt zurück, wie viele
 *  wirklich angelegt wurden (0 im Web / ohne Kalender-Zugriff). */
export function useCreateAssistantEvents() {
  const invalidate = useInvalidateEvents();
  // Gibt je Termin die EventKit-ID zurück (null, wenn es nicht geklappt hat) —
  // in DERSELBEN Reihenfolge wie die Eingabe, damit der Aufrufer die Personen
  // dem richtigen Termin zuordnen kann.
  return async (termine: AssistantEventInput[]): Promise<(string | null)[]> => {
    const ids: (string | null)[] = [];
    for (const t of termine) {
      const id = await createAssistantEvent(t);
      if (id && t.erinnerung !== undefined) useSettings.getState().setTerminErinnerung(id, ausMinuten(t.erinnerung, !t.start));
      ids.push(id);
    }
    if (ids.some(Boolean)) invalidate();
    return ids;
  };
}

export function useUpdateEvent() {
  const invalidate = useInvalidateEvents();
  return useMutation({
    mutationFn: ({ event, draft }: { event: DeviceEvent; draft: EventDraft }) => updateDeviceEvent(event, draft),
    onSuccess: invalidate,
  });
}

/**
 * Einen Termin löschen und den Weg zurück mitgeben — samt allem, was daran hing.
 * Gibt es kein weiteres Vorkommen, zeigten Aufgaben, Notizen und Chats sonst ins
 * Leere: sie bleiben, nur ihre Verknüpfung geht mit dem Termin.
 */
export async function terminEntfernen(event: DeviceEvent): Promise<() => Promise<void>> {
  const personen = (await getEventPersonRepository().getAll()).filter((l) => l.eventId === event.id);
  const erinnerung = useSettings.getState().terminErinnerungen[event.id];
  const wieder = await deleteDeviceEvent(event);
  const rest = await findeTermin(event.id);
  const geloest: ((id: string) => Promise<void>)[] = [];
  if (!rest) {
    useSettings.getState().setTerminErinnerung(event.id, undefined);
    for (const repo of [getTaskRepository(), getNoteRepository(), getChatRepository()]) {
      for (const x of await repo.getAll()) {
        if (x.eventId !== event.id) continue;
        await repo.update(x.id, { eventId: null });
        geloest.push((id) => repo.update(x.id, { eventId: id }));
      }
    }
  }
  return async () => {
    const id = await wieder();
    if (!id) return;
    for (const f of geloest) await f(id);
    if (erinnerung !== undefined) useSettings.getState().setTerminErinnerung(id, erinnerung);
    if (id === event.id) return;
    // Neue Kennung (iPhone): Personen, Dokumente und Fotos ziehen mit um. Läuft
    // die Serie weiter, behält sie ihre — das Vorkommen bekommt die Personen dazu.
    for (const l of personen) {
      await getEventPersonRepository().link(id, l.personId);
      if (!rest) await getEventPersonRepository().unlink(event.id, l.personId);
    }
    if (rest) return;
    for (const n of await getNoteRepository().getAll()) {
      const body = verweisUmhaengen(n.body, 'termin', event.id, id);
      if (body !== n.body) await getNoteRepository().update(n.id, { body });
    }
    for (const d of (await getDocumentRepository().getAll()).filter((x) => x.eventId === event.id)) {
      await getDocumentRepository().remove(d.id);
      await getDocumentRepository().add({ ...d, eventId: id });
    }
    for (const f of await getPhotoRepository().getForEvent(event.id)) {
      await getPhotoRepository().remove(f.id);
      await getPhotoRepository().restore([{ ...f, eventId: id }]);
    }
  };
}

/** Alles auffrischen, was an einem Termin hängen kann. */
export function useTermineAuffrischen() {
  const invalidate = useInvalidateEvents();
  const qc = useQueryClient();
  return () => {
    invalidate();
    for (const k of [queryKeys.tasks, ['notes'], ['chats'], eventPeopleKey, ['event-documents'], ['photos']]) void qc.invalidateQueries({ queryKey: k });
  };
}

export function useDeleteEvent() {
  const auffrischen = useTermineAuffrischen();
  return useMutation({
    mutationFn: async (event: DeviceEvent) => {
      const zurueck = await terminEntfernen(event);
      rememberUndo('Termin gelöscht', async () => {
        await zurueck();
        auffrischen();
      });
    },
    onSuccess: auffrischen,
  });
}
