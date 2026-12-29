// deviceCalendar.ts — Anbindung an den Gerätekalender über EventKit
// (expo-calendar, neue Shared-Object-API in SDK 56). Alle in iOS
// eingerichteten Accounts (iCloud, Google, Outlook, …) erscheinen hier
// automatisch — kein eigener Sync, kein Backend. Web: ein eigener Kalender
// (data/web/termine.ts) und, wenn verbunden, der iPhone-Kalender über iCloud
// (data/web/icloud.web.ts) und Google (data/web/google.web.ts), hinter denselben Funktionen.
import { Platform } from 'react-native';

import { googleKalender, googleListe } from '@/data/web/google';
import { icloudKalender, icloudListe, icloudNeu, icloudWeg, neuesKommtIn } from '@/data/web/icloud';
import {
  anhaengeLoesen,
  terminAendern,
  terminAnlegen,
  termineImFenster,
  terminLoeschen,
  WEB_KALENDER_ID,
  type WebTermin,
} from '@/data/web/termine';

import { Fehlersatz } from '@/lib/fehlersatz';
import { parseDateStr, toDateStr } from '@/lib/dates';
import { endeAb } from '@/lib/terminZeit';

const web = Platform.OS === 'web';
export const deviceCalendarAvailable = web || Platform.OS === 'ios' || Platform.OS === 'android';

/** Der eigene Kalender im Browser braucht keine Erlaubnis: Termine stehen dort von
 *  Anfang an da, statt nach dem ersten Bild nachzurücken. */
export const kalenderOhneFrage = web;

export type DeviceCalendar = {
  id: string;
  title: string;
  color: string;
  allowsModifications: boolean;
  /** Account-Name (z. B. „iCloud", „Gmail") — zur Gruppierung/Anzeige. */
  sourceName: string;
};

export type DeviceEvent = {
  /** Instanz-eindeutig (Serientermine liefern mehrere Instanzen derselben id). */
  key: string;
  id: string;
  calendarId: string;
  title: string;
  notes: string | null;
  /**
   * Ort des Termins — genau das Feld, das EventKit `location` nennt.
   *
   * Bewusst ein freier Text und keine Koordinate: „Küche", „Zoom", „bei Oma"
   * sind genauso gute Orte wie eine Adresse, und ein Feld, das auf eine
   * gefundene Adresse besteht, lehnt die Hälfte davon ab. Wer eine Adresse
   * einträgt, bekommt den Weg zur Karte trotzdem — das entscheidet die
   * Karten-App, nicht wir.
   */
  location: string | null;
  allDay: boolean;
  start: Date;
  end: Date;
  recurring: boolean;
  /** Im Browser: ein Termin mit Gästen ist nur zu lesen — bei jeder Änderung
   *  verschickte iCloud Mails an sie. Am iPhone entscheidet das der Kalender. */
  gaeste?: boolean;
  /** Im Browser: Stoa versteht nicht alles an diesem Termin — nur lesen. */
  unklar?: boolean;
  /** Natives Shared Object (im Web ein gleich geformter Ersatz) — für
   *  update()/delete(). Nie serialisieren. */
  native: Pick<import('expo-calendar').ExpoCalendarEvent, 'update' | 'delete'>;
};

// Lazy require, damit der Web-Bundle expo-calendar nicht zieht (Muster data/index.ts).
function mod(): typeof import('expo-calendar') {
  return require('expo-calendar') as typeof import('expo-calendar');
}

/** Nur prüfen, nie fragen — fürs Dashboard (der Prompt gehört in den Kalender-Tab). */
export async function hasCalendarPermission(): Promise<boolean> {
  if (!deviceCalendarAvailable) return false;
  if (web) return true;
  const Calendar = mod();
  const current = await Calendar.getCalendarPermissions();
  return current.granted;
}

export async function ensureCalendarPermission(): Promise<boolean> {
  if (!deviceCalendarAvailable) return false;
  if (web) return true;
  const Calendar = mod();
  const current = await Calendar.getCalendarPermissions();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const req = await Calendar.requestCalendarPermissions();
  return req.granted;
}

export async function getEventCalendars(): Promise<DeviceCalendar[]> {
  if (!deviceCalendarAvailable) return [];
  if (web) {
    const da = [{ id: WEB_KALENDER_ID, title: 'Stoa', color: '#2B5FA6', allowsModifications: true, sourceName: '' }, ...(await icloudKalender()), ...googleKalender()];
    // Zuerst der, in den Neues kommt: so schlägt ihn auch der Editor vor.
    const zuerst = (await neuesKommtIn()) ?? WEB_KALENDER_ID;
    return da.sort((a, b) => Number(b.id === zuerst) - Number(a.id === zuerst));
  }
  const Calendar = mod();
  const cals = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  return cals.map((c) => ({
    id: c.id,
    title: c.title,
    color: c.color ?? '#7E8C5C',
    allowsModifications: c.allowsModifications,
    sourceName: c.source?.name ?? '',
  }));
}

function toDate(v: string | Date): Date {
  return v instanceof Date ? v : new Date(v);
}

type NativePatch = Parameters<DeviceEvent['native']['update']>[0];

function vonWebTermin(t: WebTermin): DeviceEvent {
  return {
    key: t.id,
    id: t.serie ?? t.id,
    calendarId: WEB_KALENDER_ID,
    title: t.title || 'Ohne Titel',
    notes: t.notes,
    location: t.location,
    allDay: t.allDay,
    start: new Date(t.start),
    end: new Date(t.end),
    recurring: false,
    // `updateDeviceEvent` schickt immer den ganzen Entwurf — fehlende Felder
    // gibt es hier also nicht, nur leere.
    native: {
      update: async (p: NativePatch) => {
        await terminAendern(t.id, {
          title: p.title ?? t.title,
          notes: p.notes || null,
          location: p.location || null,
          allDay: p.allDay === true,
          start: toDate(p.startDate ?? t.start).toISOString(),
          end: toDate(p.endDate ?? t.end).toISOString(),
        });
      },
      delete: async () => {
        await terminLoeschen(t.id);
      },
    } as DeviceEvent['native'],
  };
}

/** Alle Termine aller Kalender im Zeitraum (Serien werden als Instanzen geliefert). */
export async function listDeviceEvents(from: Date, to: Date): Promise<DeviceEvent[]> {
  if (!deviceCalendarAvailable) return [];
  if (web) {
    const [eigene, iphone, google] = await Promise.all([termineImFenster(from, to), icloudListe(from, to), googleListe(from, to)]);
    return [...eigene.map(vonWebTermin), ...iphone, ...google].sort((a, b) => a.start.getTime() - b.start.getTime());
  }
  const Calendar = mod();
  const cals = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  if (cals.length === 0) return [];
  const events = await Calendar.listEvents(cals, from, to);
  return events.map((e) => {
    const start = toDate(e.startDate);
    return {
      key: `${e.id}:${start.getTime()}`,
      id: e.id,
      calendarId: e.calendarId,
      title: e.title || 'Ohne Titel',
      notes: e.notes ? e.notes : null,
      location: e.location ? e.location : null,
      allDay: e.allDay,
      start,
      end: toDate(e.endDate),
      recurring: e.recurrenceRule !== null,
      native: e,
    };
  });
}

const TAG_MS = 24 * 60 * 60 * 1000;

/**
 * Einen Termin über seine Kennung finden — für Verknüpfungen, die nur sie
 * kennen. Bei Serien zählt das Vorkommen am `tag`, sonst das nächste, sonst das
 * letzte vergangene. Gesucht wird in Fenstern: EventKit liefert höchstens vier
 * Jahre am Stück, und meist liegt der Termin nah.
 */
export async function findeTermin(id: string, tag?: string, now: Date = new Date()): Promise<DeviceEvent | null> {
  if (!(await hasCalendarPermission())) return null;
  const im = async (von: number, bis: number) =>
    (await listDeviceEvents(new Date(von), new Date(bis)))
      .filter((e) => e.id === id || e.key === id)
      .sort((a, b) => a.start.getTime() - b.start.getTime());
  if (tag) {
    const beginn = parseDateStr(tag).getTime();
    const amTag = await im(beginn, beginn + TAG_MS - 1);
    if (amTag.length > 0) return amTag[0];
  }
  const jetzt = now.getTime();
  for (const tage of [60, 1400]) {
    const kommend = (await im(jetzt, jetzt + tage * TAG_MS)).find((e) => e.end.getTime() >= jetzt);
    if (kommend) return kommend;
  }
  for (const tage of [60, 1400]) {
    const vorbei = await im(jetzt - tage * TAG_MS, jetzt);
    if (vorbei.length > 0) return vorbei[vorbei.length - 1];
  }
  return null;
}

/**
 * Die Termine des iPhone-Kalenders für ein Backup, das im Browser geöffnet
 * werden soll: ein Jahr zurück, zwei voraus. Rein lesend und ohne nachzufragen
 * — kein Zugriff heißt `undefined`, dann steht im Backup eben nichts davon.
 */
export async function termineFuersBackup(now: Date = new Date()): Promise<WebTermin[] | undefined> {
  if (web) return undefined; // liest `buildBackup` selbst aus dem Browser
  try {
    if (!(await hasCalendarPermission())) return undefined;
    const jahr = now.getFullYear();
    const von = new Date(jahr - 1, now.getMonth(), now.getDate());
    const bis = new Date(jahr + 2, now.getMonth(), now.getDate());
    const events = new Map((await listDeviceEvents(von, bis)).map((e) => [e.key, e]));
    return [...events.values()].map((e) => ({
      id: e.recurring ? e.key : e.id,
      title: e.title,
      notes: e.notes,
      location: e.location,
      allDay: e.allDay,
      start: e.start.toISOString(),
      end: e.end.toISOString(),
      ...(e.recurring ? { serie: e.id } : {}),
    }));
  } catch {
    return undefined;
  }
}

/** Standard-Kalender fürs Anlegen (iOS); sonst erster beschreibbarer. */
export async function defaultCalendarId(): Promise<string | null> {
  if (!deviceCalendarAvailable) return null;
  if (web) return (await neuesKommtIn()) ?? WEB_KALENDER_ID;
  const Calendar = mod();
  if (Platform.OS === 'ios') {
    try {
      return Calendar.getDefaultCalendarSync().id;
    } catch {
      /* kein Default → Fallback unten */
    }
  }
  const cals = await getEventCalendars();
  return cals.find((c) => c.allowsModifications)?.id ?? null;
}

export type EventDraft = {
  title: string;
  notes: string | null;
  location: string | null;
  allDay: boolean;
  start: Date;
  end: Date;
};

/** Legt den Termin an und gibt seine EventKit-ID zurück — an ihr hängen Fotos,
 *  Dokumente und (seit v1.74.0) die Personen. */
export async function createDeviceEvent(calendarId: string, draft: EventDraft): Promise<string | null> {
  if (web) {
    if (calendarId !== WEB_KALENDER_ID) return icloudNeu(calendarId, draft);
    return terminAnlegen({ ...draft, start: draft.start.toISOString(), end: draft.end.toISOString() });
  }
  const Calendar = mod();
  const cal = await Calendar.ExpoCalendar.get(calendarId);
  const created = await cal.createEvent({
    title: draft.title,
    notes: draft.notes ?? undefined,
    location: draft.location ?? undefined,
    allDay: draft.allDay,
    startDate: draft.start,
    endDate: draft.end,
  });
  return created?.id ?? null;
}

// ——— Termin aus einer Assistenten-Aktion (Sprach-Sheet, Chat, Braindump). ———
export type AssistantEventInput = {
  titel: string;
  datum: string;
  /** Letzter Tag EINSCHLIESSLICH — mehrtägige Termine (Urlaub, Reise, Messe). */
  enddatum?: string;
  start?: string;
  ende?: string;
  notiz?: string;
  ort?: string;
};

/** Baut aus {datum, start, ende} einen EventDraft — rein & testbar (lokale Zeit,
 *  KEIN UTC). Ohne start: ganztägig. Ende ≤ Start oder fehlend → eine Stunde. */
export function buildEventDraft(input: AssistantEventInput): EventDraft {
  const base = parseDateStr(input.datum);
  // Der letzte Tag, sofern er wirklich nach dem ersten liegt. Ein „enddatum"
  // davor wäre ein Termin, der vor seinem Anfang endet — dann gilt der erste.
  const letzterTag = input.enddatum && input.enddatum > input.datum ? parseDateStr(input.enddatum) : null;

  if (!input.start) {
    // Ganztägig: EventKit speichert das Ende EXKLUSIV, also der Tag NACH dem
    // letzten. Bis v1.67 kannte diese Zeile nur `base` — ein Urlaub vom 3. bis
    // 10. stand einen einzigen Tag im Kalender, und das Ende landete als Prosa
    // in der Notiz, weil das Modell keinen anderen Platz dafür hatte.
    const end = new Date(letzterTag ?? base);
    end.setDate(end.getDate() + 1);
    return { title: input.titel, notes: input.notiz ?? null, location: input.ort ?? null, allDay: true, start: base, end };
  }

  const [sh, sm] = input.start.split(':').map(Number);
  const start = new Date(base);
  start.setHours(sh, sm, 0, 0);
  // Mit Uhrzeit UND mehreren Tagen: das Ende liegt am letzten Tag (Zugfahrt
  // über Nacht, Seminar Fr 9 Uhr bis So 16 Uhr).
  const endTag = letzterTag ?? base;
  let end: Date;
  if (input.ende) {
    if (letzterTag) {
      const [eh, em] = input.ende.split(':').map(Number);
      end = new Date(endTag);
      end.setHours(eh, em, 0, 0);
    } else end = endeAb(start, input.ende);
  } else if (letzterTag) {
    // Kein Ende genannt, aber mehrere Tage → bis zur selben Uhrzeit am
    // letzten Tag; eine Stunde wäre hier offensichtlich falsch.
    end = new Date(endTag);
    end.setHours(sh, sm, 0, 0);
  } else {
    end = new Date(start.getTime() + 60 * 60 * 1000);
  }
  if (end.getTime() <= start.getTime()) end = new Date(start.getTime() + 60 * 60 * 1000);
  return { title: input.titel, notes: input.notiz ?? null, location: input.ort ?? null, allDay: false, start, end };
}

/**
 * Legt einen Termin im Standard-Kalender an. Kümmert sich um Berechtigung und
 * Kalender-Wahl; gibt die Event-ID zurück (null = kein Zugriff/Web/Fehler).
 *
 * Die ID zählt seit v1.74.0: an ihr hängen die Personen, die der Assistent im
 * selben Zug vorgeschlagen hat. Ohne sie wären „Abendessen" und „Anna" ein
 * Termin und eine Person, die einander nicht kennen.
 */
export async function createAssistantEvent(input: AssistantEventInput): Promise<string | null> {
  if (!deviceCalendarAvailable) return null;
  try {
    const granted = await ensureCalendarPermission();
    if (!granted) return null;
    const calId = await defaultCalendarId();
    if (!calId) return null;
    return await createDeviceEvent(calId, buildEventDraft(input));
  } catch {
    return null;
  }
}

export async function updateDeviceEvent(ev: DeviceEvent, draft: EventDraft): Promise<void> {
  await ev.native.update({
    title: draft.title,
    notes: draft.notes ?? '',
    // Leerer String, nicht undefined: einen Ort zu ENTFERNEN muss möglich
    // sein, und `undefined` hieße für EventKit „nicht anfassen".
    location: draft.location ?? '',
    allDay: draft.allDay,
    startDate: draft.start,
    endDate: draft.end,
  });
}

/**
 * Löscht den Termin und gibt den Weg zurück mit: er legt ihn wieder an und nennt
 * seine Kennung. Auf dem iPhone ist das eine NEUE — EventKit vergibt sie selbst;
 * der Aufrufer hängt Verknüpftes dann um.
 */
export async function deleteDeviceEvent(ev: DeviceEvent): Promise<() => Promise<string | null>> {
  if (web && googleKalender().some((k) => k.id === ev.calendarId)) throw new Fehlersatz('Google-Termine lassen sich in Stoa nur lesen.');
  if (web && ev.calendarId !== WEB_KALENDER_ID) {
    const zurueck = await icloudWeg(ev);
    if (!zurueck) throw new Fehlersatz('Diesen Termin gibt es im iPhone-Kalender nicht mehr.');
    // Läuft die Serie weiter, behält sie, was an ihr hängt.
    const anhaenge = (await findeTermin(ev.id)) ? null : await anhaengeLoesen(ev.id);
    return async () => {
      await zurueck();
      await anhaenge?.();
      return ev.id;
    };
  }
  if (web) {
    const zurueck = await terminLoeschen(ev.key);
    return async () => {
      await zurueck();
      return ev.id;
    };
  }
  // Vorher ablesen: nach dem Löschen gibt das native Objekt nichts mehr her.
  const { alarms, url, availability } = ev.native as import('expo-calendar').ExpoCalendarEvent;
  await ev.native.delete();
  return async () => {
    const cal = await mod().ExpoCalendar.get(ev.calendarId);
    const neu = await cal.createEvent({
      title: ev.title,
      notes: ev.notes ?? undefined,
      location: ev.location ?? undefined,
      allDay: ev.allDay,
      startDate: ev.start,
      endDate: ev.end,
      alarms: alarms ?? undefined,
      url: url ?? undefined,
      availability: availability ?? undefined,
    });
    return neu?.id ?? null;
  };
}

/**
 * Den Termin wiederfinden, den ein Vorschlag meint — auch wenn er seither
 * verschoben wurde. Bei einer Serie zählt nur genau dieses Vorkommen: ein
 * anderes zu nehmen hieße, den falschen Tag zu ändern.
 */
export async function terminZumBezug(b: { key: string; id: string; start: string; serie?: boolean }): Promise<DeviceEvent | null> {
  if (!(await hasCalendarPermission())) return null;
  const tag = parseDateStr(toDateStr(new Date(b.start)));
  const amTag = await listDeviceEvents(tag, new Date(tag.getTime() + TAG_MS - 1));
  const genau = amTag.find((e) => e.key === b.key);
  if (genau || b.serie) return genau ?? null;
  // Im Browser ist `key` die Zeile selbst; `id` kann eine übernommene Serie sein.
  return findeTermin(web ? b.key : b.id);
}
