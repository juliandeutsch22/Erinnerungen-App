// geburtstage.ts — Geburtstage von Personen. Rein und prüfbar.
//
// Das Jahr ist freiwillig: von vielen kennt man nur den Tag. Gespeichert wird
// '1990-05-12' oder '--05-12'.
import type { Person } from '@/data/types';
import { addDays, daysBetween, parseDateStr } from '@/lib/dates';
import type { TerminFuerMitteilung } from '@/lib/terminErinnerung';

const FORM = /^(\d{4}|-)-(\d{2})-(\d{2})$/;
/** Ein Schaltjahr: den 29. Februar gibt es als Geburtstag. */
const SCHALTJAHR = 2024;

const zwei = (n: number) => String(n).padStart(2, '0');
const tageIm = (jahr: number, monat: number) => new Date(jahr, monat, 0).getDate();

export function istGeburtstag(w: unknown): w is string {
  const m = typeof w === 'string' ? FORM.exec(w) : null;
  if (!m) return false;
  const [monat, tag] = [Number(m[2]), Number(m[3])];
  return monat >= 1 && monat <= 12 && tag >= 1 && tag <= tageIm(m[1] === '-' ? SCHALTJAHR : Number(m[1]), monat);
}

/** Wann er in diesem Jahr gefeiert wird. Der 29. Februar rückt sonst auf den 28. */
export function geburtstagIn(jahr: number, g: string): string {
  const [monat, tag] = g.slice(-5).split('-').map(Number);
  return `${jahr}-${zwei(monat)}-${zwei(Math.min(tag, tageIm(jahr, monat)))}`;
}

const geburtsjahr = (g: string): number | null => (g.startsWith('-') ? null : Number(g.slice(0, 4)));

/** Wie alt jemand an seinem Geburtstag in diesem Jahr wird. null = unbekannt. */
export function alterIn(jahr: number, g: string): number | null {
  const j = geburtsjahr(g);
  return j === null || jahr <= j ? null : jahr - j;
}

export type Geburtstag = { person: Person; tag: string; alter: number | null };

/** Steht er schon im Kalender (aus den Kontakten des iPhones oder von Hand)?
 *  Dann nicht ein zweites Mal. */
const imKalender = (p: Person, titel: readonly string[]): boolean => {
  const vorname = p.name.trim().split(/\s+/)[0].toLowerCase();
  return titel.some((t) => /geburtstag|birthday/i.test(t) && t.toLowerCase().split(/[^\p{L}\p{N}-]+/u).some((w) => w === vorname || w === `${vorname}s`));
};

/** Wer an diesem Tag Geburtstag hat. `termine`: die Titel der Termine des Tages. */
export function geburtstageAm(personen: readonly Person[], tag: string, termine: readonly string[] = []): Geburtstag[] {
  const jahr = Number(tag.slice(0, 4));
  return personen.flatMap((person) => {
    const g = person.geburtstag;
    if (!istGeburtstag(g) || geburtstagIn(jahr, g) !== tag || (geburtsjahr(g) ?? 0) > jahr || imKalender(person, termine)) return [];
    return [{ person, tag, alter: alterIn(jahr, g) }];
  });
}

/** Der nächste ab heute, heute eingeschlossen. */
export function naechsterGeburtstag(g: string, today: string): { tag: string; alter: number | null; in: number } {
  const jahr = Number(today.slice(0, 4));
  const dieses = geburtstagIn(jahr, g);
  const j = dieses >= today ? jahr : jahr + 1;
  const tag = geburtstagIn(j, g);
  return { tag, alter: alterIn(j, g), in: daysBetween(today, tag) };
}

/** „12.5.1990“, „12. Mai“, „12.5.“ → gespeicherte Form. null = nicht lesbar. */
export function leseGeburtstag(text: string, today: string): string | null {
  const monate = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
  const t = text.trim().toLowerCase().replace(/jän/, 'jan').replace(/mrz|maer/, 'mär');
  if (istGeburtstag(text.trim())) return text.trim();
  const m = /^(\d{1,2})[./]\s*(?:(\d{1,2})[./]?|([a-zä]{3,9})\.?)\s*(\d{4}|\d{2})?$/.exec(t);
  if (!m) return null;
  const monat = m[2] ? Number(m[2]) : monate.findIndex((x) => m[3].startsWith(x)) + 1;
  let jahr = m[4] ? Number(m[4]) : null;
  // „90“ meint 1990, „15“ meint 2015: das jüngste Jahr, das nicht in der Zukunft liegt.
  if (jahr !== null && m[4]!.length === 2) jahr += jahr <= Number(today.slice(2, 4)) ? 2000 : 1900;
  const g = `${jahr ?? '-'}-${zwei(monat)}-${zwei(Number(m[1]))}`;
  return istGeburtstag(g) && (jahr === null || g <= today) ? g : null;
}

/** „12.5.1990“ — so steht er im Feld und auf der Seite der Person. */
export function geburtstagText(g: string): string {
  const [monat, tag] = g.slice(-5).split('-').map(Number);
  return `${tag}.${monat}.${geburtsjahr(g) ?? ''}`;
}

/** „Anna hat Geburtstag“, „Anna wird 36“. */
export const geburtstagSatz = (g: Pick<Geburtstag, 'person' | 'alter'>): string => (g.alter === null ? `${g.person.name} hat Geburtstag` : `${g.person.name} wird ${g.alter}`);

/** Geburtstage melden sich wie ganztägige Termine eines eigenen Kalenders: mit
 *  derselben Vorgabe, einzeln änderbar und als Ganzes stumm zu schalten. */
export const GEBURTSTAGE = 'geburtstage';
export const geburtstagKennung = (personId: string): string => `geburtstag:${personId}`;

export function geburtstageZumErinnern(personen: readonly Person[], von: string, tage: number, termine: readonly { title: string; start: Date }[]): TerminFuerMitteilung[] {
  const out: TerminFuerMitteilung[] = [];
  const bis = addDays(von, tage);
  for (const person of personen) {
    if (!istGeburtstag(person.geburtstag)) continue;
    for (let jahr = Number(von.slice(0, 4)); jahr <= Number(bis.slice(0, 4)); jahr += 1) {
      const tag = geburtstagIn(jahr, person.geburtstag);
      if (tag < von || tag > bis) continue;
      const start = parseDateStr(tag);
      const amTag = termine.filter((t) => t.start.toDateString() === start.toDateString()).map((t) => t.title);
      const [g] = geburtstageAm([person], tag, amTag);
      if (!g) continue;
      const id = geburtstagKennung(person.id);
      out.push({ id, key: id, calendarId: GEBURTSTAGE, title: geburtstagSatz(g), location: null, allDay: true, start, end: parseDateStr(addDays(tag, 1)), url: `/person/${person.id}` });
    }
  }
  return out;
}
