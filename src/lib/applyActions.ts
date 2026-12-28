// applyActions.ts — EINE Stelle, an der Assistenten-Vorschläge in den Bestand
// wandern. Vorher lag dieselbe Schleife dreimal (Braindump, Sprach-Sheet, Chat),
// und alle drei Fehler der letzten Fehlersuche steckten in genau dieser
// Verdreifachung: die doppelte Liste, die nie anlaufende Wiederholung und die
// nicht verankerte Fälligkeit mussten je dreimal repariert werden.
//
// Die Mutationen werden als Funktionen hereingereicht — dadurch ist das hier
// reine, testbare Logik, und die Bildschirme behalten ihre eigenen Hooks (und
// damit die Wiederholungs-Logik und die Notification-Neuplanung).
import { resolveListId, resolveTaskHandle, subtasksFromSchritte, actionDueDate, type AssistantAction } from '@/lib/assistant';
import type { List, NewList, NewPerson, NewTask, Person, Subtask, Task } from '@/data/types';
import { normalizePersonName } from '@/data/types';
import { abhakstand, type Abhakstand, mitNeuemDatum } from '@/lib/taskLogic';

export type ApplyDeps = {
  lists: List[];
  /** Nur zum Auflösen der Handles in „aenderungen" — darf leer sein. */
  tasks: Task[];
  /** Bekannte Personen — für „person" im Vorschlag. Darf leer sein. */
  people?: Person[];
  today: string;
  createList: (input: NewList) => Promise<List>;
  /** Legt eine Person an (oder gibt die gleichnamige vorhandene zurück).
   *  Fehlt die Funktion, wird „person" schlicht ignoriert. */
  createPerson?: (input: NewPerson) => Promise<Person>;
  /** Muss die angelegte Aufgabe zurückgeben — ohne id kein Rückgängig. */
  createTask: (input: NewTask) => Promise<{ id: string }>;
  /** Muss die angelegte Notiz zurückgeben — ohne id kein Rückgängig. */
  createNote: (body: string) => Promise<{ id: string }>;
  updateTask: (id: string, patch: Partial<Omit<Task, 'id'>>) => Promise<unknown>;
  completeTask: (task: Task) => Promise<unknown>;
  /** Papierkorb — NIE endgültig löschen. */
  trashTask: (id: string) => Promise<unknown>;
  /**
   * Legt die Termine an und gibt je Termin die EventKit-ID zurück (null =
   * nicht angelegt), in DERSELBEN Reihenfolge wie die Eingabe.
   *
   * Die Reihenfolge ist die ganze Zuordnung: an ihr hängt, welche Person zu
   * welchem Termin gehört. Ein `Promise<number>` (bis v1.73) konnte das nicht.
   */
  createEvents: (termine: AssistantAction['termine']) => Promise<(string | null)[]>;
  /** Hängt eine Person an einen Termin. Fehlt sie, bleibt „personen" folgenlos. */
  linkEventPerson?: (eventId: string, personId: string) => Promise<unknown>;
  /** Farbe für ein neues Projekt (Index = wievieltes in diesem Durchgang). */
  colorAt: (index: number) => string;
  /** Verknüpfung für neu angelegte Aufgaben (Chat an einem Termin). */
  taskEventId?: string | null;
  /**
   * Wohin Aufgaben gehen, für die das Modell KEINE Liste genannt hat.
   *
   * Der Bildschirm ist der Kontext: wer in einer Liste steht und dort etwas
   * eingibt, meint diese Liste — auch dann, wenn der Assistent die Eingabe
   * übernimmt. Ohne das sagte der Chip „→ Umzug", und die Aufgabe landete im
   * Eingang. Standard bleibt der Eingang.
   */
  defaultListId?: string;
};

/**
 * Was sich von einem Durchgang zurücknehmen lässt — genug, um den Bestand
 * wieder herzustellen, ohne den Durchgang zweimal zu rechnen.
 *
 * Termine fehlen hier BEWUSST: sie liegen im Gerätekalender, und dessen
 * Lösch-Weg braucht das native Event-Objekt, das `createAssistantEvent` gar
 * nicht zurückgibt. Ihn dafür umzubauen hieße, einen Löschpfad zu bauen, den
 * die Web-Verifikation nie ausführt — genau die Konstellation, aus der der
 * SQL-Fehler von v1.42 entstanden ist. Die Leiste sagt deshalb ehrlich, dass
 * Termine stehen bleiben.
 */
export type ApplyUndo = {
  /** IDs neu angelegter Aufgaben → in den Papierkorb. */
  aufgaben: string[];
  /** IDs neu angelegter Notizen → in den Papierkorb. */
  notizen: string[];
  /** IDs neu angelegter Projekte → in den Papierkorb. */
  listen: string[];
  /** Geänderte Aufgaben mit ihrem Stand VORHER. */
  aenderungen: { id: string; vorher: Partial<Omit<Task, 'id'>> }[];
  /** In den Papierkorb gelegte Aufgaben → wiederherstellen. */
  entsorgt: string[];
  /**
   * Abgehakte Aufgaben mit ihrem Stand VORHER.
   *
   * ⚠️ Nicht bloß die id: Abhaken ist bei einer Wiederholung ein DATUMS-SPRUNG
   * (`resolveCompletion`), nicht ein `completedAt`. Ein Zurücknehmen, das nur
   * `completedAt` zurücksetzt, ließe die Aufgabe eine Woche in der Zukunft
   * stehen — genau davor warnt schon der Kommentar in `useCompleteTask`.
   */
  abgehakt: ({ id: string } & Abhakstand)[];
};

export type ApplyResult = {
  projekte: number;
  aufgaben: number;
  notizen: number;
  termine: number;
  aenderungen: number;
  rueckgaengig: ApplyUndo;
};

export type UndoDeps = {
  trashTask: (id: string) => Promise<unknown>;
  restoreTask: (id: string) => Promise<unknown>;
  updateTask: (id: string, patch: Partial<Omit<Task, 'id'>>) => Promise<unknown>;
  trashNote: (id: string) => Promise<unknown>;
  trashList: (id: string) => Promise<unknown>;
};

/**
 * Einen Durchgang zurücknehmen. Die Reihenfolge ist die UMGEKEHRTE des
 * Anwendens: erst das Neue weg, dann das Geänderte zurück, zuletzt die
 * Projekte — sonst läge eine Aufgabe in einem Projekt, das es schon nicht
 * mehr gibt.
 *
 * Nichts wird endgültig gelöscht: alles geht in den Papierkorb, so wie
 * überall sonst in dieser App.
 */
export async function undoAppliedActions(u: ApplyUndo, deps: UndoDeps): Promise<void> {
  for (const id of u.aufgaben) await deps.trashTask(id);
  for (const id of u.notizen) await deps.trashNote(id);
  // Der ganze Stand zurück, nicht nur `completedAt` — siehe `ApplyUndo.abgehakt`.
  for (const { id, ...vorher } of u.abgehakt) await deps.updateTask(id, vorher);
  for (const id of u.entsorgt) await deps.restoreTask(id);
  for (const { id, vorher } of u.aenderungen) await deps.updateTask(id, vorher);
  for (const id of u.listen) await deps.trashList(id);
}

/** Leerer Rückgängig-Block — für Aufrufer, die (noch) keinen brauchen. */
export const KEIN_UNDO: ApplyUndo = { aufgaben: [], notizen: [], listen: [], aenderungen: [], entsorgt: [], abgehakt: [] };

/**
 * Wendet einen (bereits gefilterten) Aktions-Block an. Reihenfolge ist
 * bedeutsam und darf nicht getauscht werden:
 *  1. Projekte — danach kann „liste" einer Aufgabe darauf zeigen.
 *  2. Änderungen — VOR dem Anlegen, sonst könnte ein Handle auf eine gerade
 *     erst erzeugte Aufgabe treffen.
 *  3. Neue Aufgaben, Notizen, Termine.
 */
export async function applyAssistantActions(a: AssistantAction, deps: ApplyDeps): Promise<ApplyResult> {
  // 1. Projekte. Existiert der Name schon, wird die vorhandene Liste
  //    wiederverwendet — das Modell schlägt trotz Prompt gelegentlich eine
  //    bereits vorhandene vor.
  const frisch: { id: string; name: string }[] = [];
  // NUR die wirklich neu angelegten — `frisch` enthält auch wiederverwendete
  // Listen, und die darf ein Rückgängig niemals wegräumen.
  const neueListen: string[] = [];
  let projekte = 0;
  for (const l of a.listen) {
    const bestehend = resolveListId(l.name, deps.lists, '');
    if (bestehend) {
      frisch.push({ id: bestehend, name: l.name });
      continue;
    }
    const created = await deps.createList({
      name: l.name,
      icon: 'inbox',
      color: deps.colorAt(deps.lists.length + projekte),
      goal: l.ziel ?? null,
      deadline: l.deadline ?? null,
    });
    frisch.push({ id: created.id, name: created.name });
    neueListen.push(created.id);
    projekte += 1;
  }
  const alleListen = [...deps.lists, ...frisch];

  // 1b. Personen. Ein Name aus dem Vorschlag zeigt entweder auf eine
  //     vorhandene Person (Groß-/Kleinschreibung egal) oder legt eine an.
  //     Angelegt wird erst HIER, also nach dem Bestätigungs-Tipp — vorher
  //     schreibt die App nichts, auch keinen Namen.
  //
  //     Bewusst NICHT im Rückgängig-Block: eine Person ist kein Vorschlag,
  //     sondern eine Person, die es ab jetzt gibt. Sie beim Zurücknehmen
  //     wieder zu löschen, würde auch die Zuordnungen mitreißen, die inzwischen
  //     von Hand gesetzt wurden.
  const personenCache = new Map<string, string | null>();
  const resolvePerson = async (name: string | undefined | null): Promise<string | null> => {
    if (!name) return null;
    const schluessel = normalizePersonName(name);
    if (schluessel.length === 0) return null;
    const gemerkt = personenCache.get(schluessel);
    if (gemerkt !== undefined) return gemerkt;
    const vorhanden = (deps.people ?? []).find((p) => normalizePersonName(p.name) === schluessel);
    if (vorhanden) {
      personenCache.set(schluessel, vorhanden.id);
      return vorhanden.id;
    }
    if (!deps.createPerson) {
      personenCache.set(schluessel, null);
      return null;
    }
    const neu = await deps.createPerson({ name: name.trim() });
    personenCache.set(schluessel, neu.id);
    return neu.id;
  };

  // 2. Änderungen an Bestehendem.
  let aenderungen = 0;
  const rueckgaengig: ApplyUndo = { aufgaben: [], notizen: [], listen: neueListen, aenderungen: [], entsorgt: [], abgehakt: [] };
  for (const c of a.aenderungen) {
    const t = resolveTaskHandle(c.handle, deps.tasks);
    if (!t) continue; // unbekannt oder mehrdeutig → nie raten
    if (c.papierkorb) {
      await deps.trashTask(t.id);
      rueckgaengig.entsorgt.push(t.id);
      aenderungen += 1;
      continue;
    }
    let patch: Partial<Omit<Task, 'id'>> = {};
    if (c.titel) patch.title = c.titel;
    if (c.datum !== undefined) patch.dueDate = c.datum;
    if (c.zeit !== undefined) patch.dueTime = c.zeit;
    if (c.liste) patch.listId = resolveListId(c.liste, alleListen, t.listId);
    if (c.wartet_auf !== undefined) {
      // null beendet das Warten — dann muss auch der Text weg, sonst bliebe
      // eine Fußnote an einer Aufgabe, die gar nicht mehr wartet.
      patch.waiting = c.wartet_auf !== null;
      patch.waitingFor = c.wartet_auf;
    }
    if (c.person !== undefined) patch.personId = await resolvePerson(c.person);
    if (c.wiederholung === null) {
      patch.rrule = null;
      patch.rruleUntil = null;
    } else if (c.wiederholung) {
      patch.rrule = c.wiederholung;
      // Ohne Datum liefe die Wiederholung nie an.
      const datum = patch.dueDate === undefined ? t.dueDate : patch.dueDate;
      if (!datum) patch.dueDate = actionDueDate({ wiederholung: c.wiederholung }, deps.today);
    }
    // Notiz und Schritte kommen dazu — überschrieben wird nichts.
    if (c.notiz) patch.note = t.note?.trim() ? `${t.note.trimEnd()}\n${c.notiz}` : c.notiz;
    if (c.schritte) patch.subtasks = [...t.subtasks, ...subtasksFromSchritte(c.schritte)];
    // Was ein neues Datum mit verändert (Lebensspanne), muss ins „vorher“.
    patch = mitNeuemDatum(t, patch);
    if (Object.keys(patch).length > 0) {
      // Den Stand VORHER merken — und nur die Felder, die wirklich angefasst
      // werden. Ein vollständiger Task als „vorher" würde beim Zurücknehmen
      // auch überschreiben, was inzwischen woanders geändert wurde.
      const vorher: Partial<Omit<Task, 'id'>> = {};
      for (const k of Object.keys(patch) as (keyof Omit<Task, 'id'>)[]) {
        (vorher as Record<string, unknown>)[k] = t[k];
      }
      rueckgaengig.aenderungen.push({ id: t.id, vorher });
      await deps.updateTask(t.id, patch);
    }
    // Abhaken zuletzt: bei einer Wiederholung wandert dabei das Datum — das
    // soll auf dem bereits geänderten Stand geschehen.
    if (c.erledigt) {
      // Der Stand VOR dem Abhaken — und zwar nach dem Patch, denn genau der
      // wird abgehakt (`{ ...t, ...patch }`).
      const vorherStand = { ...t, ...patch };
      await deps.completeTask(vorherStand);
      rueckgaengig.abgehakt.push({ id: t.id, ...abhakstand(vorherStand) });
    }
    aenderungen += 1;
  }

  // 3. Neues.
  let aufgaben = 0;
  for (const t of a.aufgaben) {
    const subtasks: Subtask[] = subtasksFromSchritte(t.schritte);
    const neu = await deps.createTask({
      listId: resolveListId(t.liste, alleListen, deps.defaultListId ?? 'default'),
      title: t.titel,
      note: t.notiz ?? null,
      dueDate: actionDueDate(t, deps.today),
      dueTime: t.zeit ?? null,
      rrule: t.wiederholung ?? null,
      tags: t.tags ?? [],
      eventId: deps.taskEventId ?? null,
      waiting: t.wartet_auf !== undefined,
      waitingFor: t.wartet_auf ?? null,
      personId: await resolvePerson(t.person),
      subtasks,
    });
    if (neu?.id) rueckgaengig.aufgaben.push(neu.id);
    aufgaben += 1;
  }

  let notizen = 0;
  for (const n of a.notizen) {
    const neu = await deps.createNote(n);
    if (neu?.id) rueckgaengig.notizen.push(neu.id);
    notizen += 1;
  }

  // Termine zuletzt — und gleich danach die Personen daran. Erst hier gibt es
  // die Event-IDs; vorher existiert der Termin im Gerätekalender noch nicht.
  const eventIds = a.termine.length > 0 ? await deps.createEvents(a.termine) : [];
  if (deps.linkEventPerson) {
    for (let i = 0; i < a.termine.length; i += 1) {
      const eventId = eventIds[i];
      if (!eventId) continue;
      for (const name of a.termine[i].personen ?? []) {
        const personId = await resolvePerson(name);
        if (personId) await deps.linkEventPerson(eventId, personId);
      }
    }
  }
  const termine = eventIds.filter(Boolean).length;

  return { projekte, aufgaben, notizen, termine, aenderungen, rueckgaengig };
}
