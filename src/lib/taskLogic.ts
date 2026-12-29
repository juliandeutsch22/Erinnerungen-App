// taskLogic.ts — reine Ableitungen über Aufgaben (testbar, ohne UI/DB).
import type { List, Rrule, Task } from '@/data/types';
import { addDays, deadlineLabel, echterTag, isAfterCompletionRule, nextOccurrence, sollTagNach, toDateStr } from '@/lib/dates';

export function isOpen(t: Task): boolean {
  return t.completedAt === null;
}

/** Überfällig = offen, Fälligkeitsdatum vor heute. */
export function isOverdue(t: Task, today: string): boolean {
  // `isCurrent` steht hier bewusst MIT drin, nicht erst bei den Aufrufern:
  // Verfallen heißt „gegenstandslos", nicht „zu spät" — eine Aufgabe, deren
  // Anlass vorbei ist, darf nirgends als überfällig gelten. Vorher galt das nur
  // in den Listen-Zählungen und den Smart-Filtern, ausgerechnet nicht auf
  // „Heute", wo „überfällig" am lautesten steht (und wo „Überfällige auf heute
  // holen" sie mit EINEM Tipp reihenweise wiederbelebt hat).
  return isOpen(t) && isCurrent(t, today) && t.dueDate !== null && t.dueDate < today;
}

export function isDueToday(t: Task, today: string): boolean {
  return isOpen(t) && isCurrent(t, today) && t.dueDate === today;
}

/** Erledigte der letzten 30 Tage (ältere werden automatisch ausgeblendet). */
export function recentlyCompleted(tasks: Task[], today: string): Task[] {
  const cutoff = addDays(today, -30);
  return tasks
    .filter((t) => t.completedAt !== null && toDateStr(new Date(t.completedAt)) >= cutoff)
    .sort((a, b) => (a.completedAt! < b.completedAt! ? 1 : -1));
}

/** So viele erledigte Aufgaben werden höchstens aufgelistet. */
export const ERLEDIGT_KURZ = 15;

/**
 * Kürzt die Erledigt-Liste auf ein Maß, das man noch überblickt.
 *
 * Das 30-Tage-Fenster oben verhindert, dass die Liste EWIG wird — in „Alle"
 * werden daraus trotzdem schnell dreistellige Zahlen, und dann scrollt man an
 * hundert abgehakten Zeilen vorbei, um an das Panel darunter zu kommen.
 *
 * Wofür der Abschnitt da ist, sind zwei Fragen: „habe ich das schon abgehakt?"
 * und „das war ein Versehen, zurück damit". Beide betreffen das Letzte, nicht
 * das Vorletzte hundert. Was darüber hinausgeht, findet die Suche — sie führt
 * Erledigte ausdrücklich mit.
 */
export function kuerzeErledigte(erledigte: Task[], grenze: number = ERLEDIGT_KURZ): [Task[], number] {
  if (erledigte.length <= grenze) return [erledigte, 0];
  return [erledigte.slice(0, grenze), erledigte.length - grenze];
}

/**
 * Abhak-Semantik (Fahrplan §5): mit Wiederholung wandert `dueDate` zum nächsten
 * Vorkommen nach heute und die Aufgabe bleibt offen; ohne Wiederholung wird
 * `completedAt` gesetzt.
 */
export function resolveCompletion(
  t: Pick<Task, 'dueDate' | 'rrule' | 'rruleUntil'> & Partial<Pick<Task, 'subtasks' | 'waiting' | 'serienTag'>>,
  today: string,
  now: Date = new Date(),
): Partial<Task> {
  if (t.rrule && t.dueDate) {
    const rule = t.rrule as Rrule;
    // „x Tage nach Erledigung": die neue Fälligkeit zählt ab HEUTE (dem Tag des
    // Abhakens), nicht ab dem alten Datum — sonst stapelt sich Überfälliges,
    // obwohl nichts überfällig ist (Pflanzen gießen, Filter wechseln).
    const soll = isAfterCompletionRule(rule) ? nextOccurrence(today, rule) : sollTagNach(t.serienTag ?? t.dueDate, rule, today);
    const next = echterTag(soll);
    // Serienende erreicht → die Aufgabe ist endgültig fertig, statt ewig weiterzulaufen.
    if (t.rruleUntil && next > t.rruleUntil) return { completedAt: now.toISOString() };
    // Das nächste Mal beginnt von vorn: abgehakte Schritte wären sonst schon
    // „fertig“, und ein altes Warten hielte die Aufgabe aus „Heute“ heraus.
    return {
      dueDate: next,
      ...(soll !== next || t.serienTag ? { serienTag: soll === next ? null : soll } : {}),
      ...(t.subtasks?.some((s) => s.done) ? { subtasks: t.subtasks.map((s) => ({ ...s, done: false })) } : {}),
      ...(t.waiting ? { waiting: false, waitingFor: null } : {}),
    };
  }
  return { completedAt: now.toISOString() };
}

/** Der Stand, den ein Zurücknehmen des Abhakens wiederherstellen muss — alles,
 *  was `resolveCompletion` anfassen kann. */
export type Abhakstand = Pick<Task, 'completedAt' | 'dueDate' | 'serienTag' | 'subtasks' | 'waiting' | 'waitingFor'>;
export function abhakstand(t: Abhakstand): Abhakstand {
  return { completedAt: t.completedAt, dueDate: t.dueDate, serienTag: t.serienTag ?? null, subtasks: t.subtasks, waiting: t.waiting ?? false, waitingFor: t.waitingFor ?? null };
}

/** Dieses EINE Mal an einem anderen Tag — die Serie behält ihren Rhythmus. Wer den
 *  Rhythmus selbst ändern will, tut das im Editor (dort zählt das neue Datum). */
export function einmalAuf(t: Pick<Task, 'dueDate' | 'rrule' | 'serienTag'>, dueDate: string): Pick<Task, 'dueDate'> & { serienTag?: string | null } {
  if (!t.dueDate || !t.rrule || isAfterCompletionRule(t.rrule)) return { dueDate };
  const soll = t.serienTag ?? t.dueDate;
  return { dueDate, serienTag: soll === dueDate ? null : soll };
}

/**
 * Hält Datum und Lebensspanne widerspruchsfrei. Wer eine Aufgabe hinter ihr
 * Verfallsdatum legt, will sie noch — sonst bliebe sie „Anlass vorbei“ und damit
 * unsichtbar. Liegt das neue Datum vor dem Startdatum, gilt sinngemäß dasselbe.
 * Ohne Datum gibt es weder Uhrzeit noch Wiederholung.
 */
export function mitNeuemDatum<P extends Partial<Omit<Task, 'id'>>>(
  t: Pick<Task, 'startDate' | 'expiresOn'> & Partial<Pick<Task, 'dueDate' | 'rrule' | 'serienTag'>>,
  patch: P,
): P & Partial<Task> {
  // Ein neues Datum oder eine neue Regel fängt den Rhythmus von vorn an.
  const neuAb = t.serienTag && !('serienTag' in patch) && ((patch.dueDate !== undefined && patch.dueDate !== t.dueDate) || (patch.rrule !== undefined && patch.rrule !== t.rrule));
  const out: P & Partial<Task> = neuAb ? { ...patch, serienTag: null } : { ...patch };
  if (patch.dueDate === undefined) return out;
  if (patch.dueDate === null) {
    out.dueTime = null;
    out.rrule = null;
    out.rruleUntil = null;
    return out;
  }
  const ende = 'expiresOn' in patch ? patch.expiresOn : t.expiresOn;
  const start = 'startDate' in patch ? patch.startDate : t.startDate;
  if (ende && patch.dueDate > ende) out.expiresOn = null;
  if (start && patch.dueDate < start) out.startDate = null;
  return out;
}

/**
 * Dasselbe für die anderen beiden Enden der Spanne: „nicht vor“ und „verfällt“.
 * Das zuletzt Gewählte gilt, das andere weicht aus — wie im Editor.
 */
export function mitNeuerSpanne<P extends Partial<Omit<Task, 'id'>>>(t: Partial<Pick<Task, 'dueDate' | 'startDate' | 'expiresOn'>>, patch: P): P & Partial<Task> {
  const out: P & Partial<Task> = { ...patch };
  const faellig = () => (out.dueDate === undefined ? t.dueDate : out.dueDate);
  if (patch.startDate) {
    const f = faellig();
    if (f && f < patch.startDate) out.dueDate = patch.startDate;
    const ende = 'expiresOn' in out ? out.expiresOn : t.expiresOn;
    if (ende && ende < patch.startDate) out.expiresOn = null;
  }
  if (patch.expiresOn && out.expiresOn) {
    const f = faellig();
    if (f && f > patch.expiresOn) out.dueDate = patch.expiresOn;
    if (!('startDate' in patch) && t.startDate && t.startDate > patch.expiresOn) out.startDate = null;
  }
  return out;
}

/** Neue Aufgaben tragen als `sort` ihren Anlage-Zeitstempel; nach dem Sortieren
 *  von Hand sind es kleine, gleichmäßige Zahlen (`useReorderTasks`). */
export function istVonHandSortiert(t: Pick<Task, 'sort'>): boolean {
  return t.sort < 1e11;
}

/**
 * Reihenfolge einer LISTE. Hat jemand sie von Hand sortiert, gilt genau das —
 * Neues hängt sich hinten an. Sonst: Fälliges zuerst, der Rest nach Anlage.
 */
export function listenReihenfolge(tasks: Task[]): Task[] {
  const out = [...tasks];
  if (tasks.some(istVonHandSortiert)) return out.sort((a, b) => a.sort - b.sort);
  return out.sort((a, b) => {
    if (a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1;
      if (b.dueDate === null) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    return byTimeThenCreation(a, b);
  });
}

/** Sortierung innerhalb einer Gruppe: Uhrzeit zuerst (ohne Uhrzeit ans Ende),
 *  dann die Reihenfolge von Hand bzw. die der Anlage. */
export function byTimeThenCreation(a: Task, b: Task): number {
  if (a.dueTime !== b.dueTime) {
    if (a.dueTime === null) return 1;
    if (b.dueTime === null) return -1;
    return a.dueTime < b.dueTime ? -1 : 1;
  }
  if (a.sort !== b.sort) return a.sort - b.sort;
  return a.createdAt < b.createdAt ? -1 : 1;
}

export type TodayGroups = {
  overdue: Task[];
  timed: Task[]; // heute, mit Uhrzeit (chronologisch)
  untimed: Task[]; // heute, ohne Uhrzeit, tagsüber
  /** Heute, ohne Uhrzeit, ausdrücklich für den Abend. Der Tag ist keine Liste,
   *  er hat zwei Temperaturen — was nach Feierabend passiert, gehört nicht
   *  zwischen die Arbeitssachen. */
  evening: Task[];
};

/** Gruppen des Heute-Screens: überfällig → heute mit Uhrzeit → heute ohne Uhrzeit. */
export function groupToday(tasks: Task[], today: string): TodayGroups {
  const overdue = tasks
    .filter((t) => isOverdue(t, today))
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : a.dueDate! > b.dueDate! ? 1 : byTimeThenCreation(a, b)));
  const dueToday = tasks.filter((t) => isDueToday(t, today));
  return {
    overdue,
    timed: dueToday.filter((t) => t.dueTime !== null).sort(byTimeThenCreation),
    // Mit Uhrzeit hat eine Aufgabe ihren Platz auf der Zeitachse — die
    // Abend-Markierung wirkt deshalb nur ohne.
    untimed: dueToday.filter((t) => t.dueTime === null && !t.evening).sort(byTimeThenCreation),
    evening: dueToday.filter((t) => t.dueTime === null && !!t.evening).sort(byTimeThenCreation),
  };
}

/**
 * Auto-Übernahme (Fahrplan Horizont 1): überfällige Aufgaben „auf heute holen".
 * Ergebnis sind die zu setzenden Patches (dueDate → heute); die Uhrzeit bleibt
 * unangetastet, erledigte/undatierte bleiben außen vor. Reine Funktion.
 */
export function adoptOverdueToToday(tasks: Task[], today: string): { id: string; patch: Partial<Omit<Task, 'id'>> }[] {
  return tasks.filter((t) => isOverdue(t, today)).map((t) => ({ id: t.id, patch: einmalAuf(t, today) }));
}

/**
 * Projekt-Fortschritt einer Liste: erledigte gegen alle Aufgaben (offen +
 * erledigt). ratio in [0,1]; leere Liste → 0. Reine Funktion.
 */
export function listProgress(tasks: Task[]): { done: number; total: number; ratio: number } {
  const total = tasks.length;
  const done = tasks.filter((t) => !isOpen(t)).length;
  return { done, total, ratio: total === 0 ? 0 : done / total };
}

export type DayGroup = { date: string; tasks: Task[] };

/**
 * Wochenvorschau (Startscreen): offene Aufgaben der nächsten `days` Tage
 * NACH heute, gruppiert nach Tag — nur Tage, für die etwas ansteht.
 */
export function groupUpcomingDays(tasks: Task[], today: string, days: number = 6): DayGroup[] {
  const horizon = addDays(today, days);
  const byDate = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!isOpen(t) || t.dueDate === null) continue;
    if (t.dueDate <= today || t.dueDate > horizon) continue;
    // Gemessen am TAG der Fälligkeit: was heute noch schlummert, dann aber dran
    // ist, gehört in die Vorschau. Wartendes nicht.
    if (!isCurrent(t, t.dueDate)) continue;
    const arr = byDate.get(t.dueDate) ?? [];
    arr.push(t);
    byDate.set(t.dueDate, arr);
  }
  return [...byDate.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, dayTasks]) => ({ date, tasks: dayTasks.sort(byTimeThenCreation) }));
}

export type PlannedGroup = { key: 'ueberfaellig' | 'heute' | 'morgen' | 'woche' | 'spaeter'; title: string; tasks: Task[] };

/** „Geplant"-Gruppierung: Überfällig / Heute / Morgen / Diese Woche (7 Tage) / Später. */
export function groupPlanned(tasks: Task[], today: string): PlannedGroup[] {
  const open = tasks
    .filter((t) => isOpen(t) && t.dueDate !== null)
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : a.dueDate! > b.dueDate! ? 1 : byTimeThenCreation(a, b)));
  const tomorrow = addDays(today, 1);
  const weekEnd = addDays(today, 7);
  const groups: PlannedGroup[] = [
    { key: 'ueberfaellig', title: 'Überfällig', tasks: open.filter((t) => t.dueDate! < today) },
    { key: 'heute', title: 'Heute', tasks: open.filter((t) => t.dueDate! === today) },
    { key: 'morgen', title: 'Morgen', tasks: open.filter((t) => t.dueDate! === tomorrow) },
    { key: 'woche', title: 'Diese Woche', tasks: open.filter((t) => t.dueDate! > tomorrow && t.dueDate! <= weekEnd) },
    { key: 'spaeter', title: 'Später', tasks: open.filter((t) => t.dueDate! > weekEnd) },
  ];
  return groups.filter((g) => g.tasks.length > 0);
}

/**
 * Der Zustand eines Projekts mit Deadline — an EINER Stelle, weil er vorher an
 * drei Stellen unterschiedlich entschieden wurde: Listen-Übersicht und
 * Projekt-Seite prüften den Fortschritt, der KALENDER gar nicht. Dort stand
 * deshalb „7 Tage überfällig" unter einem Projekt, in dem längst alles erledigt
 * war.
 *
 * Reihenfolge der Prüfung ist bedeutsam: ausdrücklich abgeschlossen schlägt
 * „alles erledigt" schlägt Deadline.
 */
export type ProjectState = 'abgeschlossen' | 'alles-erledigt' | 'laeuft';

export function projectState(
  list: Pick<List, 'completedAt'>,
  progress: { done: number; total: number },
): ProjectState {
  if (list.completedAt) return 'abgeschlossen';
  if (progress.total > 0 && progress.done >= progress.total) return 'alles-erledigt';
  return 'laeuft';
}

/** Beschriftung unter einem Projekt. Ein ruhendes Projekt mahnt NIE. */
export function projectDeadlineLabel(
  list: Pick<List, 'completedAt' | 'deadline'>,
  progress: { done: number; total: number },
  today: string,
): string | null {
  const state = projectState(list, progress);
  if (state === 'abgeschlossen') return 'Abgeschlossen';
  if (state === 'alles-erledigt') return 'Alles erledigt';
  return list.deadline ? deadlineLabel(list.deadline, today) : null;
}

/** Darf das Projekt im Kalender als Deadline auftauchen? Ruhendes nicht. */
export function projectShowsDeadline(
  list: Pick<List, 'completedAt' | 'deadline' | 'deletedAt'>,
  progress: { done: number; total: number },
): boolean {
  if (list.deletedAt || !list.deadline) return false;
  return projectState(list, progress) === 'laeuft';
}

// ——— Lebensspanne einer Aufgabe: ab wann, bis wann. ———
// Eine Aufgabe kannte bisher genau EINEN Zeitpunkt: fällig. Das erzeugt zwei
// Sorten Rauschen — Dinge, die noch nicht dran sind, stehen trotzdem im Weg;
// und Dinge, deren Anlass vorbei ist, gelten als „überfällig", obwohl sie
// schlicht gegenstandslos sind. Beides bekommt jetzt ein eigenes Datum.

/** Schlummert die Aufgabe noch? (Startdatum liegt in der Zukunft.) */
export function isDormant(t: Pick<Task, 'startDate'>, today: string): boolean {
  return !!t.startDate && t.startDate > today;
}

/** Ist der Anlass vorbei? Nicht „zu spät" — sondern gegenstandslos. */
export function isExpired(t: Pick<Task, 'expiresOn' | 'completedAt'>, today: string): boolean {
  return t.completedAt === null && !!t.expiresOn && t.expiresOn < today;
}

/**
 * Liegt die Aufgabe bei jemand anderem? Dann ist sie gerade nicht deine
 * Handlung — und hat auf „Heute" und im Überfällig-Stapel nichts verloren.
 *
 * Erledigtes zählt bewusst NICHT als wartend: eine abgehakte Aufgabe ist
 * fertig, egal wer sie am Ende getan hat. Sonst verschwände sie aus der
 * Erledigt-Sektion.
 */
export function isWaiting(t: Pick<Task, 'waiting' | 'completedAt'>): boolean {
  return t.completedAt === null && t.waiting === true;
}

/**
 * Zählt die Aufgabe in den normalen Ansichten mit? Schlummernde, verfallene
 * und wartende werden ausgeblendet — sie sind nicht gelöscht, nur nicht jetzt
 * bzw. nicht deine Handlung.
 * WICHTIG: erledigte Aufgaben filtert weiterhin `isOpen`; das hier ist eine
 * ZUSÄTZLICHE Bedingung, keine Ersetzung.
 *
 * Dass „wartend" HIER steht und nicht bei jedem Aufrufer einzeln, ist der
 * ganze Punkt: `isCurrent` ist das eine Tor, durch das Heute, Überfällig, die
 * Wochenvorschau, „Geplant" und die Smart-Filter gehen. Eine wartende Aufgabe
 * kann so nirgends als Versäumnis auftauchen.
 */
export function isCurrent(
  t: Pick<Task, 'startDate' | 'expiresOn' | 'completedAt' | 'waiting'>,
  today: string,
): boolean {
  return !isDormant(t, today) && !isExpired(t, today) && !isWaiting(t);
}

/** Wartende, noch offene Aufgaben — für die eigene ruhige Ansicht. */
export function waitingTasks(tasks: Task[]): Task[] {
  return tasks.filter((t) => !t.deletedAt && isWaiting(t));
}

/**
 * In welchen Abschnitt einer LISTE gehört die Aufgabe? Genau einen.
 *
 * Bis v1.74 rechnete der Listen-Bildschirm seine vier Gruppen einzeln aus, und
 * die Bedingungen überlappten: eine Aufgabe, die WARTET und deren Startdatum
 * noch in der Zukunft liegt, stand unter „Später" UND unter „Warten auf" —
 * dieselbe Zeile zweimal auf einem Bildschirm, mit zwei Haken, die dasselbe
 * meinen.
 *
 * Die Rangfolge ist eine Aussage, keine Willkür:
 *  1. `verfallen` — der Anlass ist vorbei. Endgültig; daran ändert kein Warten
 *     und kein Startdatum mehr etwas.
 *  2. `warten`    — es liegt bei jemand anderem. Das sagt mehr über das Jetzt
 *     als „noch nicht dran": man wartet ja bereits.
 *  3. `spaeter`   — es ist schlicht noch nicht so weit.
 *  4. `offen`     — der Normalfall.
 *
 * Erledigtes ist hier NICHT dabei: es hat seine eigene Sektion und darf nicht
 * verschwinden, nur weil es zufällig auch verfallen wäre.
 */
export type ListenGruppe = 'offen' | 'warten' | 'spaeter' | 'verfallen';

export function listenGruppe(t: Task, today: string): ListenGruppe {
  if (isExpired(t, today)) return 'verfallen';
  if (isWaiting(t)) return 'warten';
  if (isDormant(t, today)) return 'spaeter';
  return 'offen';
}

/**
 * Was unter einer wartenden Aufgabe steht. Bewusst OHNE Dauer („seit zwölf
 * Tagen") — das wäre ein Schuld-Zähler für etwas, das man gar nicht in der
 * Hand hat.
 */
export function waitingLabel(t: Pick<Task, 'waiting' | 'waitingFor' | 'completedAt'>, personName?: string | null): string | null {
  if (!isWaiting(t)) return null;
  const worauf = (t.waitingFor ?? '').trim();
  if (personName && worauf) return `Wartet auf ${personName} · ${worauf}`;
  if (personName) return `Wartet auf ${personName}`;
  if (worauf) return `Wartet auf ${worauf}`;
  return 'Wartet';
}

/** Verfallene, noch offene Aufgaben — für den ruhigen Aufräum-Hinweis. */
export function expiredTasks(tasks: Task[], today: string): Task[] {
  return tasks.filter((t) => !t.deletedAt && isExpired(t, today));
}

/** Wie eine Lebensspanne unter der Aufgabe steht. null = nichts zu sagen. */
export function lifespanLabel(
  t: Pick<Task, 'startDate' | 'expiresOn' | 'completedAt'>,
  today: string,
): string | null {
  if (isExpired(t, today)) return 'Anlass vorbei';
  if (isDormant(t, today)) return `ab ${t.startDate}`;
  if (t.expiresOn) return `bis ${t.expiresOn}`;
  return null;
}

/**
 * Welche Aufgaben an einem Tag unter IHREM Termin stehen: was dran ist (offen,
 * nicht wartend, nicht für einen späteren Tag) und was an diesem Tag erledigt
 * wurde. Alles andere bleibt in seiner eigenen Gruppe — sonst zöge ein
 * wöchentlicher Termin auch die Aufgabe für nächste Woche mit.
 */
export function anTerminen(tasks: Task[], eventIds: Set<string>, tag: string): Map<string, Task[]> {
  const m = new Map<string, Task[]>();
  for (const t of tasks) {
    if (!t.eventId || !eventIds.has(t.eventId) || t.deletedAt) continue;
    const zeigen =
      t.completedAt !== null
        ? toDateStr(new Date(t.completedAt)) === tag
        : isCurrent(t, tag) && (t.dueDate === null || t.dueDate <= tag);
    if (!zeigen) continue;
    const arr = m.get(t.eventId) ?? [];
    arr.push(t);
    m.set(t.eventId, arr);
  }
  for (const arr of m.values()) arr.sort((a, b) => Number(a.completedAt !== null) - Number(b.completedAt !== null) || byTimeThenCreation(a, b));
  return m;
}
