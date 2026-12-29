// types.ts — Domänen-Typen der Erinnerungen-App (Fahrplan §5).
//
// Fälligkeiten sind bewusst LOKALE Kalenderwerte ('YYYY-MM-DD' + 'HH:MM'),
// keine UTC-Timestamps — sonst rutschen ganztägige Aufgaben bei Zeitzonen-/
// Sommerzeitwechsel um einen Tag (Fahrplan §8.2).

/** Die festen Rhythmen — seit jeher gespeicherte Werte, nie umbenennen. */
export type RrulePreset = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';

/**
 * Wiederholung. Statt echter RRULE bewusst kurze, lesbare Zeichenketten —
 * rückwärtskompatibel: alte Aufgaben tragen weiterhin nur die Presets.
 *
 *  - Preset            fester Rhythmus ab dem Fälligkeitsdatum
 *  - `every:<n><d|w|m|y>` alle n Tage/Wochen/Monate/Jahre ab dem Fälligkeitsdatum
 *  - `after:<n><d|w|m|y>` n Tage/… NACH dem Erledigen (Pflanzen gießen, Filter
 *                       wechseln) — richtet sich nicht nach dem Kalender,
 *                       sondern danach, wann du es zuletzt getan hast.
 */
export type RruleUnit = 'd' | 'w' | 'm' | 'y';
export type Rrule =
  | RrulePreset
  | `every:${number}${RruleUnit}`
  | `after:${number}${RruleUnit}`
  /** Feste Wochentage, JS-Nummern (0=So … 6=Sa), aufsteigend und
   *  kommagetrennt: 'wd:1,4' = jeden Montag und Donnerstag. */
  | `wd:${string}`;

/** Ein Schritt innerhalb einer Aufgabe (Checkliste). */
export type Subtask = {
  id: string;
  title: string;
  done: boolean;
};

export type List = {
  id: string;
  name: string;
  /** lucide-Icon-Name, z. B. 'inbox', 'shopping-cart', 'briefcase'. */
  icon: string;
  /** Akzentfarbe (Hex) — aus einer kuratierten Palette, nicht frei. */
  color: string;
  /** Projekt-Ziel: worauf die Liste hinarbeitet (frei, optional). */
  goal: string | null;
  /** Projekt-Deadline ('YYYY-MM-DD', optional) — macht die Liste zum Projekt. */
  deadline: string | null;
  /** Papierkorb (30 Tage); optional wie bei Task — fehlend = aktiv. */
  deletedAt?: string | null; // ISO
  sort: number;
  createdAt: string; // ISO
  /** Abgeschlossen (ISO), null = läuft. Ein abgeschlossenes Projekt mahnt
   *  nicht mehr: keine Deadline-Anzeige, kein Punkt im Kalender.
   *  Optional, damit Alt-Daten ohne das Feld gültig bleiben. */
  completedAt?: string | null;
};

export type Task = {
  id: string;
  listId: string;
  title: string;
  note: string | null;
  dueDate: string | null; // 'YYYY-MM-DD' | null
  dueTime: string | null; // 'HH:MM' | null (nur mit dueDate)
  rrule: Rrule | null;
  /** Ende der Serie ('YYYY-MM-DD'): rückt die Wiederholung darüber hinaus,
   *  wird die Aufgabe endgültig erledigt. Optional — fehlend = ohne Ende. */
  rruleUntil?: string | null;
  /**
   * Der Tag, an dem dieses Mal nach der REGEL dran wäre — nur gesetzt, wenn
   * `dueDate` davon abweicht: einmalig verschoben, oder der Monat ist kürzer
   * („am 31.“ im Februar). Darf deshalb ein Tag sein, den es nicht gibt
   * ('2026-02-31'). Von hier zählt das nächste Mal, sonst verrutschte die Serie.
   */
  serienTag?: string | null;
  /** AB wann die Aufgabe überhaupt sichtbar ist ('YYYY-MM-DD').
   *  „Winterreifen wechseln" gehört in den Oktober — bis dahin existiert sie,
   *  liegt aber nicht im Weg. Null = ab sofort. */
  startDate?: string | null;
  /** BIS wann sie noch Sinn hat ('YYYY-MM-DD'). Danach ist sie nicht überfällig,
   *  sondern gegenstandslos („Karten fürs Konzert kaufen" nach dem Konzert).
   *  Null = ohne Verfall. */
  expiresOn?: string | null;
  /** Gehört in die zweite Hälfte des Tages („Anna anrufen", nicht zwischen die
   *  Arbeitssachen). Wirkt nur bei Aufgaben OHNE Uhrzeit — mit Uhrzeit hat die
   *  Aufgabe ihren Platz auf der Zeitachse. */
  evening?: boolean;
  flagged: boolean;
  /** An einen Gerätekalender-Termin gehängt (EventKit-Event-ID), null = frei. */
  eventId: string | null;
  /** null = offen. Bei Wiederholung: Instanz abgehakt → dueDate rückt weiter, bleibt null. */
  completedAt: string | null; // ISO
  /** Papierkorb (30 Tage, wie Notizen); optional, damit Alt-Daten/Fixtures ohne
   *  das Feld gültig bleiben — fehlend = aktiv. */
  deletedAt?: string | null; // ISO
  /** geplante lokale Notification (zum Ersetzen/Abbrechen), null = keine geplant. */
  notificationId: string | null;
  /**
   * Die Aufgabe liegt bei jemand anderem und ist gerade NICHT deine Handlung.
   *
   * Bis dahin gab es dafür nur zwei schlechte Wege: immer weiter verschieben
   * (fühlt sich nach Versagen an) oder ins Projekt verbannen (dann sieht man
   * sie nie wieder). Wartend heißt: raus aus „Heute" und aus dem
   * Überfällig-Stapel, aber weiter im Projekt, in der Suche und in einer
   * eigenen ruhigen Ansicht. **Kein Zähler, keine Mahnung** — nie „du wartest
   * seit zwölf Tagen".
   *
   * Optional im Typ, damit Alt-Daten ohne das Feld gültig bleiben.
   */
  waiting?: boolean;
  /** Worauf/auf wen gewartet wird, frei („Angebot vom Dachdecker"). Rein
   *  beschreibend — den Zustand trägt `waiting`, damit es nie zwei Wahrheiten
   *  gibt. Steht eine PERSON dahinter, gehört sie in `personId`. */
  waitingFor?: string | null;
  /** Die Person, an der diese Aufgabe hängt (siehe `Person`). */
  personId?: string | null;
  /** Frei vergebbare Tags (kleingeschrieben, ohne #) — kontextübergreifend filterbar. */
  tags: string[];
  /** Checkliste innerhalb der Aufgabe (eine Ebene). */
  subtasks: Subtask[];
  createdAt: string; // ISO
  sort: number;
};

/** Felder, die beim Anlegen vom Aufrufer kommen (Rest wird generiert). */
export type NewTask = {
  listId: string;
  title: string;
  note?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  rrule?: Rrule | null;
  rruleUntil?: string | null;
  startDate?: string | null;
  expiresOn?: string | null;
  evening?: boolean;
  flagged?: boolean;
  eventId?: string | null;
  waiting?: boolean;
  waitingFor?: string | null;
  personId?: string | null;
  tags?: string[];
  subtasks?: Subtask[];
};

/**
 * Eine Person, an der etwas hängt.
 *
 * Stoa kannte Listen, Termine, Notizen und Tags — aber keine Personen. Dabei
 * hängt ein großer Teil aller offenen Punkte an jemandem: „Angebot vom
 * Dachdecker", „mit Anna wegen Urlaub reden", „Papa Fotos schicken". Die drei
 * lagen an drei Orten und waren nur zu finden, wenn man sich erinnerte, dass
 * es sie gibt. Der Moment, in dem eine Personen-Ansicht trägt, ist der, in dem
 * man jemanden zufällig trifft.
 *
 * Ein Name genügt. Wer mehr will, holt sich die Person seit v1.75.0 aus dem
 * Adressbuch (siehe `contactId`) — das bleibt aber optional: der Dachdecker,
 * den man nie eingespeichert hat, ist genauso eine Person.
 */
export type Person = {
  id: string;
  name: string;
  /** Freie Notiz zur Person („Dachdecker, über Kollegin"). */
  note: string | null;
  /**
   * Telefon und E-Mail — beim Import aus dem Adressbuch KOPIERT, nicht
   * verlinkt (siehe `contactId`). Antippbar auf dem Personen-Screen: das ist
   * der eigentliche Ertrag, denn „Angebot vom Dachdecker" wartet, und von dort
   * bis zum Anruf sollen es zwei Tipps sein.
   */
  phone?: string | null;
  email?: string | null;
  /**
   * Woher die Person kam: die Kennung des Adressbuch-Eintrags. NUR Herkunft —
   * Name, Nummer und E-Mail liegen als eigene Felder in Stoa.
   *
   * Die Alternative wäre ein reiner Zeiger gewesen (nur die Kennung merken,
   * alles andere live aus den Kontakten lesen). Dagegen sprachen drei Dinge:
   * ohne Kontakt-Zugriff hätte JEDE Person ihren Namen verloren; im Backup
   * stünden Kennungen, die auf einem anderen iPhone ins Leere zeigen; und ein
   * Person OHNE Adressbuch-Eintrag („der Dachdecker") könnte gar nicht
   * existieren. Der Preis der Kopie ist, dass sie veraltet — dagegen gibt es
   * „Aus Kontakten aktualisieren".
   */
  contactId?: string | null;
  /** 'YYYY-MM-DD', ohne Jahr '--MM-DD' (siehe lib/geburtstage.ts). */
  geburtstag?: string | null;
  sort: number;
  createdAt: string; // ISO
};

export type NewPerson = {
  name: string;
  note?: string | null;
  phone?: string | null;
  email?: string | null;
  contactId?: string | null;
  geburtstag?: string | null;
};

/** Namen vergleichbar machen — „anna" und „Anna " sind dieselbe Person. */
export function normalizePersonName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Tag normalisieren: klein, ohne führendes #, keine Leerzeichen. */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-');
}

export type NewList = {
  name: string;
  icon: string;
  color: string;
  goal?: string | null;
  deadline?: string | null;
};

/** Eine Notiz: Inhalt ohne Handlung — kein Datum, kein „erledigt".
 *  Titel = erste Zeile des Textes (iOS-Notizen-Verhalten, siehe noteLogic).
 *  Optional an EINE Erinnerung (taskId) und/oder EINEN Termin (eventId)
 *  gehängt; eine Erinnerung/ein Termin kann mehrere Notizen tragen. */
export type Note = {
  id: string;
  body: string;
  taskId: string | null;
  /** EventKit-Event-ID (wie bei Fotos). */
  eventId: string | null;
  /**
   * Zugehörige Liste bzw. Projekt: worum es geht. Der ORT einer Notiz ist
   * ihr Ordner (`folderId`); beides steht nebeneinander, und beides ist
   * freiwillig — das Plus fragt weiterhin nichts.
   *
   * Optional im Typ, damit Alt-Daten ohne das Feld gültig bleiben.
   */
  listId?: string | null;
  /** Die Person, um den es in dieser Notiz geht (siehe `Person`). */
  personId?: string | null;
  /** Ordner (siehe `NoteFolder`). Gibt es ihn nicht mehr, liegt sie in keinem. */
  folderId?: string | null;
  /** Angeheftet — steht in der Liste oben vor den Datumsgruppen. */
  pinned: boolean;
  /** Papierkorb: gesetzt = „Zuletzt gelöscht" (30 Tage), null = aktiv. */
  deletedAt: string | null; // ISO
  createdAt: string; // ISO
  updatedAt: string; // ISO
};

/** Wonach ein intelligenter Ordner sammelt. Was fehlt, zählt nicht mit. */
export type OrdnerRegeln = {
  /** true: alles muss zutreffen, false: eines genügt. */
  alle: boolean;
  tags?: string[];
  listId?: string | null;
  personId?: string | null;
  /** Hat eine Checkliste mit offenen Punkten. */
  offen?: boolean;
  angeheftet?: boolean;
  /** Hat Fotos oder Dokumente. */
  anhang?: boolean;
  /** In den letzten N Tagen bearbeitet. */
  tage?: number | null;
};

/** Ein Ordner für Notizen. Mit `smart` liegt nichts darin — er sammelt. */
export type NoteFolder = {
  id: string;
  name: string;
  /** Liegt in diesem Ordner; null = ganz oben. */
  parentId: string | null;
  smart: OrdnerRegeln | null;
  sort: number;
  createdAt: string;
};

/** Ein Assistenten-Chat: optional an EINEN Termin und/oder EINE Erinnerung
 *  gehängt. `context` ist der beim Anlegen eingefrorene Termin-Kontext
 *  (Titel, Daten, Ort) — so bleibt der Chat auch ohne Kalenderzugriff lesbar. */
export type Chat = {
  id: string;
  title: string;
  eventId: string | null;
  taskId: string | null;
  /** An eine Notiz gehängt: der Chat liest ihren Inhalt LIVE (kein Snapshot). */
  noteId: string | null;
  /** Zugehörige Liste bzw. Projekt — wie bei der Notiz, siehe dort.
   *  Optional, damit Alt-Daten ohne das Feld gültig bleiben. */
  listId?: string | null;
  /** Die Person, um den es in diesem Chat geht (siehe `Person`). */
  personId?: string | null;
  context: string | null;
  /** Papierkorb (30 Tage, wie Notizen), null = aktiv. */
  deletedAt: string | null; // ISO
  createdAt: string; // ISO
  updatedAt: string; // ISO
};

export type ChatMessage = {
  id: string;
  chatId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string; // ISO
};

/**
 * Ein Eintrag im Haushaltsbuch. Wiederkehrendes liegt als EIN Eintrag da; die
 * einzelnen Male rechnet `vorkommen` (lib/haushalt.ts) aus.
 */
export type Buchung = {
  id: string;
  /** In Cent und immer positiv; die Richtung sagt `art`. */
  betrag: number;
  art: 'aus' | 'ein';
  titel: string;
  /** Kennung einer Kategorie. Gibt es sie nicht mehr, zählt „Sonstiges“. */
  kategorie: string;
  /** Tag bzw. erstes Mal. Bei „am 31.“ kann das ein Soll-Tag sein, den es nicht
   *  gibt (siehe `Task.serienTag`) — zum Anzeigen gehört `echterTag` darum. */
  datum: string;
  /** Nie `after:` — Geld fließt nach dem Kalender. */
  rrule: Rrule | null;
  /** Letzter Tag der Serie, einschließlich. */
  bis: string | null;
  /** Einzelne Male einer Serie: anderer Betrag, null = entfällt. */
  ausnahmen: Record<string, number | null>;
  notiz: string | null;
  personId: string | null;
  /** Zu welchem Projekt sie gehört. */
  listId: string | null;
  /** Aus welcher Aufgabe sie entstand. */
  taskId: string | null;
  createdAt: string;
  deletedAt: string | null;
};

export type NeueBuchung = Pick<Buchung, 'betrag' | 'art' | 'titel' | 'kategorie' | 'datum'> & Partial<Omit<Buchung, 'id' | 'createdAt' | 'deletedAt'>>;

/** Dependency-freier ID-Generator (ein Nutzer, ein Gerät — kein UUID nötig). */
export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}
