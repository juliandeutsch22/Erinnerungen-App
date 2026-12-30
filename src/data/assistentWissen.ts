// assistentWissen.ts — was der Assistent über die App weiß, an EINER Stelle.
//
// Geladen wird im Moment der FRAGE, nicht beim Öffnen des Bildschirms: wer
// gleich nach dem Start fragt, bekäme sonst „keine Termine“ zur Antwort, nur
// weil der Kalender noch nicht da war. Liegt alles im Zwischenspeicher, kostet
// das nichts.
import { useQueryClient } from '@tanstack/react-query';

import { calendarKeys } from '@/data/calendarQueries';
import { getDocumentRepository, getEventPersonRepository, getFolderRepository, getListRepository, getNoteRepository, getPersonRepository, getPhotoRepository, getTaskRepository } from '@/data/index';
import { haushaltStand } from '@/data/haushaltQueries';
import { foldersKey } from '@/data/folderQueries';
import { notesKey } from '@/data/noteQueries';
import { peopleKey } from '@/data/personQueries';
import { queryKeys } from '@/data/queries';
import type { SichtTermin } from '@/lib/aenderungen';
import { buildAppContext, type ToolData, UEBERBLICK_TAGE } from '@/lib/assistant';
import { notizZuAnhang } from '@/lib/ordnerLogic';
import { addDays, parseDateStr, toDateStr } from '@/lib/dates';
import { type DeviceEvent, getEventCalendars, hasCalendarPermission, listDeviceEvents } from '@/lib/deviceCalendar';
import { vorlaufFuer, vorlaufText } from '@/lib/terminErinnerung';
import { useSettings } from '@/theme/settings.store';

/** Termine zwischen zwei Tagen (einschließlich). null = kein Zugriff — das ist
 *  etwas anderes als „keine Termine“ und muss auch anders klingen. */
async function termine(von: string, bis: string) {
  if (!(await hasCalendarPermission())) return null;
  return sichtTermine(await listDeviceEvents(parseDateStr(von), new Date(parseDateStr(addDays(bis, 1)).getTime() - 1000)));
}

/** Dazu, was der Kalender selbst nicht sagt: wer dabei ist und ob man den
 *  Termin überhaupt ändern darf (Feiertage, abonnierte Kalender). */
export async function sichtTermine(events: DeviceEvent[]): Promise<(DeviceEvent & SichtTermin)[]> {
  if (events.length === 0) return [];
  const [kalender, dabei, people] = await Promise.all([getEventCalendars(), getEventPersonRepository().getAll(), getPersonRepository().getAll()]);
  const nurLesen = new Set(kalender.filter((k) => !k.allowsModifications).map((k) => k.id));
  const name = new Map(people.map((p) => [p.id, p.name]));
  const wahl = useSettings.getState();
  return events.map((e) => ({
    ...e,
    erinnerung: e.klingeltSelbst && vorlaufFuer(e, wahl) === null ? 'vom iPhone' : vorlaufText(vorlaufFuer(e, wahl)),
    nurLesen: nurLesen.has(e.calendarId) || e.gaeste === true || e.unklar === true,
    personen: dabei.filter((l) => l.eventId === e.id).flatMap((l) => name.get(l.personId) ?? []),
  }));
}

export type Wissen = { kontext: string; toolData: ToolData };

export function useAssistentWissen(): () => Promise<Wissen> {
  const qc = useQueryClient();
  return async () => {
    const today = toDateStr(new Date());
    const bis = addDays(today, UEBERBLICK_TAGE);
    const staleTime = 15_000;
    const [tasks, lists, notes, people, ordner, photos, docs, haushalt, events] = await Promise.all([
      qc.fetchQuery({ queryKey: queryKeys.tasks, queryFn: async () => (await getTaskRepository().getAll()).filter((t) => !t.deletedAt), staleTime }),
      qc.fetchQuery({ queryKey: queryKeys.lists, queryFn: async () => (await getListRepository().getAll()).filter((l) => !l.deletedAt), staleTime }),
      qc.fetchQuery({ queryKey: notesKey, queryFn: () => getNoteRepository().getAll(), staleTime }),
      qc.fetchQuery({ queryKey: peopleKey, queryFn: () => getPersonRepository().getAll(), staleTime }),
      qc.fetchQuery({ queryKey: foldersKey, queryFn: () => getFolderRepository().getAll(), staleTime }),
      getPhotoRepository().getAll(),
      getDocumentRepository().getAll(),
      haushaltStand(),
      // Ein klemmender Kalender darf die Frage nicht verhindern.
      qc.fetchQuery({ queryKey: [...calendarKeys.events(today, bis), 'assistent'], queryFn: () => termine(today, bis), staleTime }).catch(() => null),
    ]);
    return {
      kontext: buildAppContext({ events: events ?? [], tasks, lists, notes, people, ordner, haushalt, today, bis, calendarDenied: events === null }),
      toolData: {
        tasks,
        lists,
        notes,
        people,
        ordner,
        haushalt,
        mitAnhang: new Set([...photos, ...docs].flatMap((x) => notizZuAnhang(x.eventId) ?? [])),
        today,
        termine: (von, b) => termine(von, b).catch(() => null), gesehen: { termine: [...(events ?? [])], notizen: new Set() },
      },
    };
  };
}
