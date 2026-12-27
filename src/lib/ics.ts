// ics.ts — Termine der Web-App als Kalender-Datei (RFC 5545). Der Weg aus dem
// Browser in Apple, Google oder Outlook: dort entscheidet das Kalender-Programm,
// in welchen Kalender sie kommen — Stoa schreibt nirgends ungefragt hinein.
import type { WebTermin } from '@/data/web/termine';

const zwei = (n: number) => String(n).padStart(2, '0');
const utc = (d: Date) => `${d.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
const tag = (d: Date) => `${d.getFullYear()}${zwei(d.getMonth() + 1)}${zwei(d.getDate())}`;
const text = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Höchstens 75 Oktette je Zeile — gezählt in UTF-8, ohne ein Zeichen zu teilen. */
function falten(zeile: string): string {
  let aus = '';
  let laenge = 0;
  for (const z of zeile) {
    const c = z.codePointAt(0) as number;
    const n = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    if (laenge + n > 75) {
      aus += '\r\n ';
      laenge = 1;
    }
    aus += z;
    laenge += n;
  }
  return aus;
}

/** Erster Tag NACH dem Termin. Manche Kalender enden um 00:00 des Folgetags,
 *  andere um 23:59 — beides meint denselben letzten Tag. */
function endTag(start: Date, end: Date): Date {
  const d = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  if (d.getTime() !== end.getTime()) d.setDate(d.getDate() + 1);
  if (tag(d) > tag(start)) return d;
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
}

export function baueIcs(termine: WebTermin[], now: Date = new Date()): string {
  const zeilen = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Stoa//DE', 'CALSCALE:GREGORIAN'];
  for (const t of termine) {
    const [start, end] = [new Date(t.start), new Date(t.end)];
    zeilen.push(
      'BEGIN:VEVENT',
      `UID:${text(t.id)}@stoa`,
      `DTSTAMP:${utc(now)}`,
      ...(t.allDay
        ? [`DTSTART;VALUE=DATE:${tag(start)}`, `DTEND;VALUE=DATE:${tag(endTag(start, end))}`]
        : [`DTSTART:${utc(start)}`, `DTEND:${utc(end)}`]),
      `SUMMARY:${text(t.title)}`,
      ...(t.location ? [`LOCATION:${text(t.location)}`] : []),
      ...(t.notes ? [`DESCRIPTION:${text(t.notes)}`] : []),
      'END:VEVENT',
    );
  }
  zeilen.push('END:VCALENDAR');
  return `${zeilen.map(falten).join('\r\n')}\r\n`;
}
