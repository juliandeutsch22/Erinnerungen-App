// applyActions.ts — EINE Stelle, an der Assistenten-Vorschläge in den Bestand
// wandern. Vorher lag dieselbe Schleife dreimal (Braindump, Sprach-Sheet, Chat),
// und alle drei Fehler der letzten Fehlersuche steckten in genau dieser
// Verdreifachung: die doppelte Liste, die nie anlaufende Wiederholung und die
// nicht verankerte Fälligkeit mussten je dreimal repariert werden.
//
// Die Mutationen werden als Funktionen hereingereicht — dadurch ist das hier
// reine, testbare Logik, und die Bildschirme behalten ihre eigenen Hooks (und
// damit die Wiederholungs-Logik und die Notification-Neuplanung).
import type { Buchung, List, NeueBuchung, NewList, NewPerson, NewTask, Note, NoteFolder, Person, Subtask, Task } from '@/data/types';
import { type NotizBezug, notizNach, notizText, type OrdnerAenderung, schritteNach, tagsNach, type TerminBezug, terminEntwurf, type TerminZiel } from '@/lib/aenderungen';
import { ausMinuten, type Vorlauf } from '@/lib/terminErinnerung';
import { actionDueDate, type AssistantAction, resolveListId, resolveTaskHandle, subtasksFromSchritte } from '@/lib/assistant';
import type { DeviceEvent, EventDraft } from '@/lib/deviceCalendar';
import { normalizePersonName } from '@/data/types';
import { ausMarkdown } from '@/lib/notizForm';
import { darunter, findeOrdner, ordnerName } from '@/lib/ordnerLogic';
import { type BuchungSchritt, buchungSchritt, type HaushaltStand, neueBuchungAus } from '@/lib/haushaltAssistent';
import { abhakstand, type Abhakstand, einmalAuf, mitNeuemDatum, mitNeuerSpanne } from '@/lib/taskLogic';

/**
 * Ein Schritt zurück. Gibt einen Satz zurück, wenn er nicht ging, ohne
 * Neueres zu überschreiben — dann bleibt das Neuere, und der Nutzer erfährt es.
 */
export type Zurueck = () => Promise<string | void>;

/** Zugriff auf Bestehendes. Gelesen wird im Moment des Übernehmens — zwischen
 *  Vorschlag und Tipp können im Chat Tage liegen. */
export type Bestand = {
  findeTermin: (b: TerminBezug) => Promise<DeviceEvent | null>;
  updateTermin: (ev: DeviceEvent, draft: EventDraft) => Promise<unknown>;
  /** Löscht den Termin samt Verknüpfungen und gibt den Weg zurück mit. */
  entferneTermin: (ev: DeviceEvent) => Promise<Zurueck>;
  /** Wer gerade dabei ist (Personen-IDs). */
  dabei: (eventId: string) => Promise<string[]>;
  unlinkEventPerson: (eventId: string, personId: string) => Promise<unknown>;
  /** Eigene Erinnerungszeit setzen (`undefined` = Vorgabe); gibt die bisherige zurück. */
  erinnern: (eventId: string, wert: Vorlauf | undefined) => Vorlauf | undefined;
  /** Auch aus dem Papierkorb — ob sie noch gilt, entscheidet das Anwenden. */
  getNote: (id: string) => Promise<Note | null>;
  updateNote: (id: string, patch: Partial<Omit<Note, 'id'>>) => Promise<unknown>;
  updateList: (id: string, patch: Partial<Omit<List, 'id'>>) => Promise<unknown>;
  /** Papierkorb samt Aufgaben; der Rückweg holt genau diese wieder. */
  trashList: (id: string) => Promise<Zurueck>;
  updatePerson: (id: string, patch: Partial<Omit<Person, 'id'>>) => Promise<unknown>;
  createFolder: (o: { name: string; parentId: string | null; tags?: string[] }) => Promise<{ id: string }>;
  updateFolder: (id: string, patch: Partial<Pick<NoteFolder, 'name' | 'parentId'>>) => Promise<unknown>;
  /** `mitInhalt`: die Notizen kommen in den Papierkorb, sonst rücken sie hinauf. */
  deleteFolder: (id: string, mitInhalt: boolean) => Promise<Zurueck>;
  /** Überall umbenennen, null = entfernen. */
  tagAendern: (tag: string, neu: string | null) => Promise<Zurueck>;
  /** Nur für den Rückweg: eine eben erst angelegte Person wieder entfernen. */
  removePerson: (id: string) => Promise<unknown>;
};

/** Das Haushaltsbuch. Jeder Schritt bringt seinen Weg zurück mit. */
export type HaushaltTun = {
  /** Der Stand in diesem Moment: eine Karte kann mehrere Schritte an einer Serie haben. */
  stand: () => Promise<HaushaltStand>;
  anlegen: (n: NeueBuchung) => Promise<Zurueck>;
  aendern: (b: Buchung, s: BuchungSchritt) => Promise<Zurueck>;
};

export type ApplyDeps = {
  bestand: Bestand;
  /** Fehlt, wenn das Haushaltsbuch ausgeschaltet ist. */
  haushalt?: HaushaltTun;
  /** Der Ort, an dem neue Einträge im Haushaltsbuch hängen, wenn nichts genannt ist. */
  buchungBezug?: Pick<NeueBuchung, 'personId' | 'listId' | 'taskId'>;
  lists: List[];
  /** Ordner für Notizen. */
  ordner?: NoteFolder[];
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
  createNote: (n: { body: string; folderId?: string; listId?: string; personId?: string; eventId?: string }) => Promise<{ id: string }>;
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
  /** Scheitert ein Schritt, geht das bereits Geschriebene hierhin zurück: sonst
   *  legte der zweite Tipp auf „Übernehmen“ die erste Hälfte doppelt an. */
  beiFehler?: (u: ApplyUndo) => Promise<unknown>;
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
  /** Alles an Terminen, Notizen, Listen und Personen — in der Reihenfolge des
   *  Anwendens, zurückgenommen wird von hinten. */
  schritte: Zurueck[];
};

export type ApplyResult = {
  projekte: number;
  aufgaben: number;
  notizen: number;
  ordner: number;
  termine: number;
  buchungen: number;
  aenderungen: number;
  /** Was es nicht mehr gibt oder inzwischen anders lautet — je ein Satz. */
  uebersprungen: string[];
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
 * Anwendens: erst Listen, Termine, Notizen (`schritte`), dann das Neue weg,
 * dann das Geänderte zurück, zuletzt die Projekte — sonst läge eine Aufgabe in einem Projekt, das es schon nicht
 * mehr gibt.
 *
 * Nichts wird endgültig gelöscht: alles geht in den Papierkorb, so wie
 * überall sonst in dieser App.
 */
export async function undoAppliedActions(u: ApplyUndo, deps: UndoDeps): Promise<string[]> {
  const hinweise: string[] = [];
  for (const schritt of [...u.schritte].reverse()) {
    const h = await schritt();
    if (h) hinweise.push(h);
  }
  for (const id of u.aufgaben) await deps.trashTask(id);
  for (const id of u.notizen) await deps.trashNote(id);
  // Der ganze Stand zurück, nicht nur `completedAt` — siehe `ApplyUndo.abgehakt`.
  for (const { id, ...vorher } of u.abgehakt) await deps.updateTask(id, vorher);
  for (const id of u.entsorgt) await deps.restoreTask(id);
  for (const { id, vorher } of u.aenderungen) await deps.updateTask(id, vorher);
  for (const id of u.listen) await deps.trashList(id);
  return hinweise;
}

/** Leerer Rückgängig-Block — für Aufrufer, die (noch) keinen brauchen. */
export const keinUndo = (): ApplyUndo => ({ aufgaben: [], notizen: [], listen: [], aenderungen: [], entsorgt: [], abgehakt: [], schritte: [] });

/**
 * Wendet einen (bereits gefilterten) Aktions-Block an. Reihenfolge ist
 * bedeutsam und darf nicht getauscht werden:
 *  1. Projekte und Umbenennungen — danach kann „liste" einer Aufgabe darauf
 *     zeigen, mit altem wie neuem Namen. Personen ebenso.
 *     Dann neue Termine: an ihnen können Aufgaben und Notizen hängen.
 *  2. Änderungen — VOR dem Anlegen von Aufgaben, sonst könnte ein Handle auf eine gerade
 *     erst erzeugte Aufgabe treffen.
 *  3. Neue Aufgaben und Notizen.
 *  4. Listen abschließen oder wegräumen — zuletzt, damit vorher noch etwas aus
 *     ihnen heraus verschoben werden kann. Ordner und Tags ebenso.
 */
export async function applyAssistantActions(a: AssistantAction, deps: ApplyDeps): Promise<ApplyResult> {
  const rueckgaengig = keinUndo();
  try {
    return await anwenden(a, deps, rueckgaengig);
  } catch (e) {
    // Scheitert auch das Aufräumen, zählt trotzdem der erste Fehler.
    await deps.beiFehler?.(rueckgaengig).catch(() => {});
    throw e;
  }
}

async function anwenden(a: AssistantAction, deps: ApplyDeps, rueckgaengig: ApplyUndo): Promise<ApplyResult> {
  const { bestand } = deps;
  const uebersprungen: string[] = [];
  let aenderungen = 0;
  // 1. Projekte. Existiert der Name schon, wird die vorhandene Liste
  //    wiederverwendet — das Modell schlägt trotz Prompt gelegentlich eine
  //    bereits vorhandene vor.
  const frisch: { id: string; name: string }[] = [];
  // NUR die wirklich neu angelegten — `frisch` enthält auch wiederverwendete
  // Listen, und die darf ein Rückgängig niemals wegräumen.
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
    rueckgaengig.listen.push(created.id);
    projekte += 1;
  }
  const alleListen: { id: string; name: string }[] = [...deps.lists, ...frisch];
  const listenAnders = a.listenAenderungen.flatMap((c) => {
    const l = deps.lists.find((x) => x.id === resolveListId(c.name, deps.lists, ''));
    if (!l) uebersprungen.push(`Die Liste „${c.name}“ gibt es nicht mehr.`);
    return l ? [{ c, l }] : [];
  });
  for (const { c, l } of listenAnders) {
    if (c.papierkorb) continue;
    const patch: Partial<Omit<List, 'id'>> = {};
    if (c.neuer_name) {
      patch.name = c.neuer_name;
      alleListen.push({ id: l.id, name: c.neuer_name });
    }
    if (c.ziel !== undefined) patch.goal = c.ziel;
    if (c.deadline !== undefined) patch.deadline = c.deadline;
    if (Object.keys(patch).length === 0) continue;
    await bestand.updateList(l.id, patch);
    rueckgaengig.schritte.push(async () => void (await bestand.updateList(l.id, vorherVon(l, patch))));
    if (c.abgeschlossen === undefined) aenderungen += 1;
  }

  // 1b. Personen. Ein Name aus dem Vorschlag zeigt entweder auf eine
  //     vorhandene Person (Groß-/Kleinschreibung egal) oder legt eine an.
  //     Angelegt wird erst HIER, also nach dem Bestätigungs-Tipp — vorher
  //     schreibt die App nichts, auch keinen Namen.
  //
  //     Bewusst NICHT im Rückgängig-Block: eine Person ist kein Vorschlag,
  //     sondern eine Person, die es ab jetzt gibt. Sie beim Zurücknehmen
  //     wieder zu löschen, würde auch die Zuordnungen mitreißen, die inzwischen
  //     von Hand gesetzt wurden. (Anders bei „personen“: dort IST sie der
  //     Vorschlag.)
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

  // Ausdrücklich genannte Personen: ergänzen, umbenennen oder neu anlegen.
  for (const p of a.personen) {
    const da = (deps.people ?? []).find((x) => normalizePersonName(x.name) === normalizePersonName(p.name));
    if (!da) {
      if (!deps.createPerson) continue;
      const neu = await deps.createPerson({ name: p.neuer_name ?? p.name, phone: p.telefon, email: p.email, geburtstag: p.geburtstag, note: p.notiz });
      // Gibt es sie unter dem neuen Namen schon, kam die vorhandene zurück —
      // die darf ein Rückgängig nicht löschen.
      if (!(deps.people ?? []).some((x) => x.id === neu.id)) rueckgaengig.schritte.push(async () => void (await bestand.removePerson(neu.id)));
      for (const n of [p.name, p.neuer_name]) if (n) personenCache.set(normalizePersonName(n), neu.id);
      aenderungen += 1;
      continue;
    }
    const patch: Partial<Omit<Person, 'id'>> = {};
    if (p.neuer_name) patch.name = p.neuer_name;
    if (p.telefon) patch.phone = p.telefon;
    if (p.email) patch.email = p.email;
    if (p.geburtstag) patch.geburtstag = p.geburtstag;
    if (p.notiz) patch.note = notizNach(da.note, { notiz: p.notiz });
    if (Object.keys(patch).length === 0) continue;
    await bestand.updatePerson(da.id, patch);
    rueckgaengig.schritte.push(async () => void (await bestand.updatePerson(da.id, vorherVon(da, patch))));
    if (p.neuer_name) personenCache.set(normalizePersonName(p.neuer_name), da.id);
    aenderungen += 1;
  }

  // 1c. Neue Termine, gleich danach die Personen daran. VOR den Aufgaben und
  //     Notizen: erst jetzt gibt es die Event-IDs, an die sich eine hängen kann.
  const eventIds = a.termine.length > 0 ? await deps.createEvents(a.termine) : [];
  // Auch sie lassen sich zurücknehmen — an einem eben angelegten Termin hängt
  // noch nichts, was der Weg über `entferneTermin` nicht mitnähme.
  for (const [i, id] of eventIds.entries()) {
    if (!id) {
      uebersprungen.push(`Der Termin „${a.termine[i].titel}“ ließ sich nicht im Kalender anlegen.`);
      continue;
    }
    rueckgaengig.schritte.push(async () => {
      const t = a.termine[i];
      const start = new Date(`${t.datum}T${t.start ?? '00:00'}:00`).toISOString();
      const ev = await bestand.findeTermin({ key: id, id, titel: t.titel, start, ende: start, ganztags: !t.start });
      if (ev) await bestand.entferneTermin(ev);
    });
  }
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
  /** Ein eben angelegter oder ein bestehender Termin. Abgewählt oder nicht
   *  angelegt: dann bleibt sie ohne. */
  const terminId = (z: TerminZiel): string | undefined =>
    z.terminBezug?.id ?? (z.terminNeu ? (eventIds[a.termine.findIndex((t) => t.marke === z.terminNeu)] ?? undefined) : undefined);

  // 1d. Ordner: vor den Notizen, die hineinkommen.
  const bestehende = deps.ordner ?? [];
  const ordnerNeu = new Map<string, string>();
  const offen = a.ordner.map((o) => ({ ...o }));
  let ordner = 0;
  /** Ein Ordner nach Name oder Pfad. Einen, der auf derselben Karte steht, legt
   *  der erste an, der ihn braucht. undefined = gibt es nicht. */
  const ordnerId = async (name: string): Promise<string | undefined> => {
    const n = ordnerName(name);
    const da = ordnerNeu.get(n) ?? findeOrdner(name, bestehende)?.id;
    if (da) return da;
    const i = offen.findIndex((o) => ordnerName(o.name) === n || (o.in && ordnerName(`${o.in}/${o.name}`) === n));
    if (i < 0) return undefined;
    const [o] = offen.splice(i, 1);
    const in_ = o.in ? await ordnerId(o.in) : undefined;
    if (o.in && !in_) uebersprungen.push(`Den Ordner „${o.in}“ gibt es nicht; „${o.name}“ liegt ganz oben.`);
    const { id } = await bestand.createFolder({ name: o.name, parentId: in_ ?? null, tags: o.tags });
    // Was inzwischen darin liegt, rückt beim Zurücknehmen hinauf.
    rueckgaengig.schritte.push(async () => void (await bestand.deleteFolder(id, false)));
    // In einen, der sammelt, lässt sich nichts legen.
    if (!o.tags) for (const k of [o.name, ...(o.in ? [`${o.in}/${o.name}`] : [])]) ordnerNeu.set(ordnerName(k), id);
    ordner += 1;
    return o.tags ? undefined : id;
  };
  /** Für eine Notiz: nur, was wirklich Notizen enthält. */
  const ablage = async (name: string): Promise<string | undefined> => {
    const id = await ordnerId(name);
    if (id && !bestehende.find((f) => f.id === id)?.smart) return id;
    uebersprungen.push(`In einen Ordner „${name}“ ließ sich nichts legen.`);
    return undefined;
  };
  const ordnerWeg: { c: OrdnerAenderung; id: string }[] = [];
  for (const c of a.ordnerAenderungen) {
    const f = findeOrdner(c.name, bestehende);
    if (!f) {
      uebersprungen.push(`Den Ordner „${c.name}“ gibt es nicht mehr.`);
      continue;
    }
    if (c.papierkorb || c.aufloesen) {
      ordnerWeg.push({ c, id: f.id });
      continue;
    }
    const patch: Partial<Pick<NoteFolder, 'name' | 'parentId'>> = {};
    if (c.neuer_name) {
      patch.name = c.neuer_name;
      ordnerNeu.set(ordnerName(c.neuer_name), f.id);
    }
    const in_ = c.in ? await ablage(c.in) : c.in;
    if (in_ === null) patch.parentId = null;
    else if (in_ && in_ !== f.id && !darunter(bestehende, f.id).some((x) => x.id === in_)) patch.parentId = in_;
    if (Object.keys(patch).length === 0) continue;
    await bestand.updateFolder(f.id, patch);
    rueckgaengig.schritte.push(async () => void (await bestand.updateFolder(f.id, vorherVon(f, patch))));
    aenderungen += 1;
  }
  while (offen.length > 0) await ordnerId(offen[0].name);

  // 2. Änderungen an Bestehendem.
  for (const c of a.aenderungen) {
    const t = resolveTaskHandle(c.handle, deps.tasks);
    if (!t) {
      // Unbekannt oder mehrdeutig → nie raten.
      uebersprungen.push('Eine Aufgabe gibt es nicht mehr.');
      continue;
    }
    if (c.papierkorb) {
      await deps.trashTask(t.id);
      rueckgaengig.entsorgt.push(t.id);
      aenderungen += 1;
      continue;
    }
    let patch: Partial<Omit<Task, 'id'>> = {};
    if (c.titel) patch.title = c.titel;
    // Verschieben meint dieses eine Mal; mit neuer Wiederholung beginnt sie dort.
    if (c.datum !== undefined) Object.assign(patch, c.datum && !c.wiederholung ? einmalAuf(t, c.datum) : { dueDate: c.datum });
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
    if (c.wiederholung_bis !== undefined && (patch.rrule ?? t.rrule)) patch.rruleUntil = c.wiederholung_bis;
    if (c.notiz !== undefined || c.notiz_neu !== undefined) patch.note = notizNach(t.note, c);
    if (c.schritte || c.schritte_abhaken || c.schritte_weg)
      patch.subtasks = [...schritteNach(t, c.schritte_abhaken, c.schritte_weg), ...subtasksFromSchritte(c.schritte)];
    if (c.tags || c.tags_weg) patch.tags = tagsNach(t.tags, c.tags, c.tags_weg);
    if (c.markiert !== undefined) patch.flagged = c.markiert;
    if (c.nicht_vor !== undefined) patch.startDate = c.nicht_vor;
    if (c.verfaellt !== undefined) patch.expiresOn = c.verfaellt;
    // „Am Abend“ und eine feste Uhrzeit schließen sich aus — das zuletzt
    // Gesagte gilt, wie im Editor.
    if (c.abends !== undefined) patch.evening = c.abends && !c.zeit;
    if (c.abends && !c.zeit && t.dueTime) patch.dueTime = null;
    if (c.zeit && t.evening) patch.evening = false;
    if (c.termin === null) patch.eventId = null;
    else if (terminId(c)) patch.eventId = terminId(c);
    if (c.erledigt === false) patch.completedAt = null;
    // Was ein neues Datum mit verändert (Lebensspanne), muss ins „vorher“.
    // Eine Uhrzeit ohne Tag gibt es nicht — dann ist heute gemeint.
    if (patch.dueTime && !(patch.dueDate === undefined ? t.dueDate : patch.dueDate)) patch.dueDate = deps.today;
    patch = mitNeuemDatum(t, mitNeuerSpanne(t, patch));
    if (Object.keys(patch).length > 0) {
      await deps.updateTask(t.id, patch);
      rueckgaengig.aenderungen.push({ id: t.id, vorher: vorherVon(t, patch) });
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

  for (const c of a.terminAenderungen) {
    const ev = c.bezug ? await bestand.findeTermin(c.bezug) : null;
    if (!ev) {
      uebersprungen.push(`Der Termin „${c.bezug?.titel ?? c.handle}“ war nicht mehr zu finden.`);
      continue;
    }
    if (c.absagen) {
      rueckgaengig.schritte.push(await bestand.entferneTermin(ev));
      aenderungen += 1;
      continue;
    }
    const alt: EventDraft = { title: ev.title, notes: ev.notes, location: ev.location, allDay: ev.allDay, start: ev.start, end: ev.end };
    const neu = terminEntwurf(alt, c);
    if (JSON.stringify(neu) !== JSON.stringify(alt)) {
      await bestand.updateTermin(ev, neu);
      rueckgaengig.schritte.push(async () => void (await bestand.updateTermin(ev, alt)));
    }
    const dabei = new Set(await bestand.dabei(ev.id));
    for (const name of c.personen ?? []) {
      const p = await resolvePerson(name);
      if (!p || dabei.has(p) || !deps.linkEventPerson) continue;
      await deps.linkEventPerson(ev.id, p);
      rueckgaengig.schritte.push(async () => void (await bestand.unlinkEventPerson(ev.id, p)));
    }
    for (const name of c.personen_weg ?? []) {
      // Wer nicht dabei sein soll, wird dafür nicht erst angelegt.
      const p = (deps.people ?? []).find((x) => normalizePersonName(x.name) === normalizePersonName(name))?.id;
      if (!p || !dabei.has(p)) continue;
      await bestand.unlinkEventPerson(ev.id, p);
      rueckgaengig.schritte.push(async () => void (await deps.linkEventPerson?.(ev.id, p)));
    }
    if (c.erinnerung !== undefined) {
      const vorher = bestand.erinnern(ev.id, ausMinuten(c.erinnerung, neu.allDay));
      rueckgaengig.schritte.push(async () => void bestand.erinnern(ev.id, vorher));
    }
    aenderungen += 1;
  }

  for (const c of a.notizAenderungen) {
    const b: NotizBezug | undefined = c.bezug;
    const n = b ? await bestand.getNote(b.id) : null;
    if (!b || !n || n.deletedAt !== null) {
      uebersprungen.push(`Die Notiz „${b?.titel ?? c.handle}“ gibt es nicht mehr.`);
      continue;
    }
    // Ganz neu geschrieben wurde sie auf dem Stand von damals. Steht inzwischen
    // etwas anderes da, ginge genau das verloren.
    if (c.text && n.updatedAt !== b.stand) {
      uebersprungen.push(`„${b.titel}“ wurde inzwischen geändert und bleibt, wie sie ist. Frag noch einmal.`);
      continue;
    }
    const patch: Partial<Omit<Note, 'id'>> = {};
    if (c.papierkorb) patch.deletedAt = new Date().toISOString();
    else {
      const body = notizText(n.body, c);
      if (body !== n.body) patch.body = body;
      if (c.angeheftet !== undefined) patch.pinned = c.angeheftet;
      if (c.ordner !== undefined) {
        const ziel = c.ordner === null ? null : await ablage(c.ordner);
        if (ziel !== undefined && ziel !== (n.folderId ?? null)) patch.folderId = ziel;
      }
      if (c.liste !== undefined) patch.listId = c.liste === null ? null : resolveListId(c.liste, alleListen, '') || n.listId;
      if (c.person !== undefined) patch.personId = await resolvePerson(c.person);
      if (c.termin === null) patch.eventId = null;
      else if (terminId(c)) patch.eventId = terminId(c);
    }
    if (Object.keys(patch).length === 0) {
      uebersprungen.push(`An „${b.titel}“ gab es nichts mehr zu ändern.`);
      continue;
    }
    await bestand.updateNote(n.id, patch);
    rueckgaengig.schritte.push(async () => {
      const { body, ...rest } = vorherVon(n, patch);
      const jetzt = await bestand.getNote(n.id);
      const anders = body !== undefined && jetzt?.body !== patch.body;
      const zurueck = { ...rest, ...(body === undefined || anders ? {} : { body }) };
      if (Object.keys(zurueck).length > 0) await bestand.updateNote(n.id, zurueck);
      return anders ? `„${b.titel}“ hat inzwischen neuen Text und bleibt so.` : undefined;
    });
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
      ...mitNeuerSpanne({}, { dueDate: actionDueDate(t, deps.today), startDate: t.nicht_vor ?? null, expiresOn: t.verfaellt ?? null }),
      dueTime: t.zeit ?? null,
      rrule: t.wiederholung ?? null,
      rruleUntil: t.wiederholung ? (t.wiederholung_bis ?? null) : null,
      evening: t.abends === true && !t.zeit,
      flagged: t.markiert ?? false,
      tags: t.tags ?? [],
      eventId: terminId(t) ?? deps.taskEventId ?? null,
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
    const neu = await deps.createNote({
      body: ausMarkdown(n.text, true),
      folderId: n.ordner ? await ablage(n.ordner) : undefined,
      listId: resolveListId(n.liste, alleListen, '') || undefined,
      personId: (await resolvePerson(n.person)) ?? undefined,
      eventId: terminId(n),
    });
    if (neu?.id) rueckgaengig.notizen.push(neu.id);
    notizen += 1;
  }

  let buchungen = 0;
  if (a.buchungen.length + a.buchungAenderungen.length > 0 && !deps.haushalt) uebersprungen.push('Das Haushaltsbuch ist ausgeschaltet.');
  else if (deps.haushalt) {
    const { haushalt } = deps;
    const listeFuer = (name: string | null | undefined) => {
      const id = name ? resolveListId(name, alleListen, '') : '';
      return id && id !== 'default' ? id : name === null ? null : undefined;
    };
    for (const c of a.buchungAenderungen) {
      const stand = await haushalt.stand();
      const b = stand.buchungen.find((x) => x.id === c.bezug?.id && x.deletedAt === null);
      const titel = c.bezug?.titel ?? c.handle;
      if (!b) {
        uebersprungen.push(`„${titel}“ steht nicht mehr im Haushaltsbuch.`);
        continue;
      }
      const schritt = buchungSchritt(b, c, stand, deps.today, { personId: c.person === undefined ? undefined : await resolvePerson(c.person), listId: listeFuer(c.liste) });
      if (!schritt) {
        uebersprungen.push(`„${titel}“ kommt an diesem Tag nicht mehr vor und bleibt, wie es ist.`);
        continue;
      }
      rueckgaengig.schritte.push(await haushalt.aendern(b, schritt));
      aenderungen += 1;
    }
    for (const n of a.buchungen) {
      const bezug = {
        ...deps.buchungBezug,
        ...(n.person ? { personId: await resolvePerson(n.person) } : {}),
        ...(listeFuer(n.liste) ? { listId: listeFuer(n.liste) } : {}),
      };
      rueckgaengig.schritte.push(await haushalt.anlegen(neueBuchungAus(n, await haushalt.stand(), deps.today, bezug)));
      buchungen += 1;
    }
  }

  // 4. Listen zur Ruhe legen oder wieder aufnehmen.
  for (const { c, l } of listenAnders) {
    if (c.papierkorb) rueckgaengig.schritte.push(await bestand.trashList(l.id));
    else if (c.abgeschlossen !== undefined) {
      await bestand.updateList(l.id, { completedAt: c.abgeschlossen ? new Date().toISOString() : null });
      rueckgaengig.schritte.push(async () => void (await bestand.updateList(l.id, { completedAt: l.completedAt ?? null })));
    } else continue;
    aenderungen += 1;
  }

  // 5. Ordner und Tags zuletzt, aus demselben Grund.
  for (const { c, id } of ordnerWeg) {
    rueckgaengig.schritte.push(await bestand.deleteFolder(id, c.papierkorb === true));
    aenderungen += 1;
  }
  for (const c of a.tagAenderungen) {
    rueckgaengig.schritte.push(await bestand.tagAendern(c.tag, c.neuer_name ?? null));
    aenderungen += 1;
  }

  return { projekte, aufgaben, notizen, ordner, termine, buchungen, aenderungen, uebersprungen, rueckgaengig };
}

/** Nur die Felder, die wirklich angefasst werden, mit ihrem Stand VORHER: ein
 *  vollständiger Eintrag überschriebe beim Zurücknehmen auch, was inzwischen
 *  woanders geändert wurde. Was es noch nie gab, geht auf leer zurück. */
function vorherVon<T extends object, P extends Partial<T>>(x: T, patch: P): P {
  return Object.fromEntries(Object.keys(patch).map((k) => [k, (x as Record<string, unknown>)[k] ?? null])) as P;
}
