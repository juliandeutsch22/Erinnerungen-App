// assistentWissen.ts — was der Assistent über die App weiß, an EINER Stelle.
//
// Geladen wird im Moment der FRAGE, nicht beim Öffnen des Bildschirms: wer
// gleich nach dem Start fragt, bekäme sonst „keine Termine“ zur Antwort, nur
// weil der Kalender noch nicht da war. Liegt alles im Zwischenspeicher, kostet
// das nichts.
import { useQueryClient } from '@tanstack/react-query';

import { calendarKeys } from '@/data/calendarQueries';
import { getListRepository, getNoteRepository, getPersonRepository, getTaskRepository } from '@/data/index';
import { notesKey } from '@/data/noteQueries';
import { peopleKey } from '@/data/personQueries';
import { queryKeys } from '@/data/queries';
import { buildAppContext, type ToolData, UEBERBLICK_TAGE } from '@/lib/assistant';
import { addDays, parseDateStr, toDateStr } from '@/lib/dates';
import { hasCalendarPermission, listDeviceEvents } from '@/lib/deviceCalendar';

/** Termine zwischen zwei Tagen (einschließlich). null = kein Zugriff — das ist
 *  etwas anderes als „keine Termine“ und muss auch anders klingen. */
async function termine(von: string, bis: string) {
  if (!(await hasCalendarPermission())) return null;
  return listDeviceEvents(parseDateStr(von), new Date(parseDateStr(addDays(bis, 1)).getTime() - 1000));
}

export type Wissen = { kontext: string; toolData: ToolData };

export function useAssistentWissen(): () => Promise<Wissen> {
  const qc = useQueryClient();
  return async () => {
    const today = toDateStr(new Date());
    const bis = addDays(today, UEBERBLICK_TAGE);
    const staleTime = 15_000;
    const [tasks, lists, notes, people, events] = await Promise.all([
      qc.fetchQuery({ queryKey: queryKeys.tasks, queryFn: async () => (await getTaskRepository().getAll()).filter((t) => !t.deletedAt), staleTime }),
      qc.fetchQuery({ queryKey: queryKeys.lists, queryFn: async () => (await getListRepository().getAll()).filter((l) => !l.deletedAt), staleTime }),
      qc.fetchQuery({ queryKey: notesKey, queryFn: () => getNoteRepository().getAll(), staleTime }),
      qc.fetchQuery({ queryKey: peopleKey, queryFn: () => getPersonRepository().getAll(), staleTime }),
      // Ein klemmender Kalender darf die Frage nicht verhindern.
      qc.fetchQuery({ queryKey: [...calendarKeys.events(today, bis), 'assistent'], queryFn: () => termine(today, bis), staleTime }).catch(() => null),
    ]);
    return {
      kontext: buildAppContext({ events: events ?? [], tasks, lists, notes, people, today, bis, calendarDenied: events === null }),
      toolData: { tasks, lists, notes, people, today, termine: (von, b) => termine(von, b).catch(() => null) },
    };
  };
}
