// calendarLogic.ts — reine Ableitungen für die Kalenderansicht (testbar ohne
// EventKit): welche lokalen Tage deckt ein Termin ab, Buckets pro Tag, Labels.
import type { List } from '@/data/types';
import { addDays, toDateStr } from '@/lib/dates';

export type SpanLike = { start: Date; end: Date; allDay: boolean };

/**
 * Lokale Kalendertage ('YYYY-MM-DD'), die ein Termin berührt. Ganztägige
 * Termine liefern ihr Ende exklusiv bzw. auf Mitternacht — eine Endzeit von
 * exakt 00:00 zählt deshalb nicht als weiterer Tag. Kappung nach 62 Tagen.
 */
export function eventDays(span: SpanLike): string[] {
  const first = toDateStr(span.start);
  let last = toDateStr(span.end);
  const endsAtMidnight =
    span.end.getHours() === 0 && span.end.getMinutes() === 0 && span.end.getSeconds() === 0;
  if (endsAtMidnight && last > first) last = toDateStr(new Date(span.end.getTime() - 1));
  if (last < first) last = first;

  const days: string[] = [];
  let cursor = first;
  while (cursor <= last && days.length < 62) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

/** Buckets pro Tag im Fenster [from..to] — mehrtägige Termine erscheinen an jedem Tag. */
export function bucketEventsByDay<T extends SpanLike>(events: T[], from: string, to: string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const ev of events) {
    for (const day of eventDays(ev)) {
      if (day < from || day > to) continue;
      const arr = map.get(day) ?? [];
      arr.push(ev);
      map.set(day, arr);
    }
  }
  // Innerhalb eines Tages: ganztägig zuerst, dann chronologisch.
  for (const arr of map.values()) {
    arr.sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.start.getTime() - b.start.getTime();
    });
  }
  return map;
}

function hm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Zeit-Label eines Termins für den angezeigten Tag: „Ganztägig", „09:00 – 10:30", „bis 14:00". */
export function eventTimeLabel(span: SpanLike, day: string): string {
  if (span.allDay) return 'Ganztägig';
  const startDay = toDateStr(span.start);
  const endDay = toDateStr(span.end);
  if (startDay === endDay) return `${hm(span.start)} – ${hm(span.end)}`;
  if (day === startDay) return `ab ${hm(span.start)}`;
  if (day === endDay) return `bis ${hm(span.end)}`;
  return 'Ganztägig';
}

/**
 * Projekt-Deadlines im Zeitfenster, nach Tag gebündelt. Listen mit Deadline
 * sind Projekte — bisher wusste der Kalender nichts davon. Papierkorb-Listen
 * zählen nicht mit.
 */
export function deadlinesByDay(lists: List[], from: string, to: string): Map<string, List[]> {
  const map = new Map<string, List[]>();
  for (const l of lists) {
    if (l.deletedAt || !l.deadline) continue;
    if (l.deadline < from || l.deadline > to) continue;
    const arr = map.get(l.deadline) ?? [];
    arr.push(l);
    map.set(l.deadline, arr);
  }
  for (const arr of map.values()) arr.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return map;
}

/** Je Termin ein Vorkommen: das nächste ab `today`, sonst das letzte vergangene.
 *  Chronologisch — eine wöchentliche Runde füllt sonst die ganze Liste. */
export function naechsteVorkommen<T extends SpanLike & { id: string }>(events: T[], today: string): T[] {
  const je = new Map<string, T>();
  const vorbei = (e: T) => eventDays(e).at(-1)! < today;
  for (const e of [...events].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const da = je.get(e.id);
    if (!da || vorbei(da)) je.set(e.id, e);
  }
  return [...je.values()].sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Beginn und Ende, wie der Termin-Editor sie führt: Tag und Uhrzeit getrennt,
 *  `endDay` einschließlich. */
export type Zeitspanne = { startDay: string; startTime: string; endDay: string; endTime: string };

// In UTC gerechnet, damit eine Zeitumstellung aus einer Stunde keine zwei macht.
const minuten = (tag: string, zeit: string): number => {
  const [y, m, d] = tag.split('-').map(Number);
  const [h, min] = zeit.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, min) / 60_000;
};
const ausMinuten = (n: number): { tag: string; zeit: string } => {
  const iso = new Date(n * 60_000).toISOString();
  return { tag: iso.slice(0, 10), zeit: iso.slice(11, 16) };
};

/** Der Beginn rückt — das Ende geht mit, die Dauer bleibt. */
export function beginnSetzen(s: Zeitspanne, neu: Partial<Pick<Zeitspanne, 'startDay' | 'startTime'>>, allDay: boolean): Zeitspanne {
  const n = { ...s, ...neu };
  if (allDay) {
    const verschub = Math.round((minuten(n.startDay, '00:00') - minuten(s.startDay, '00:00')) / 1440);
    const endDay = addDays(s.endDay, verschub);
    return { ...n, endDay: endDay < n.startDay ? n.startDay : endDay };
  }
  const dauer = minuten(s.endDay, s.endTime) - minuten(s.startDay, s.startTime);
  const ende = ausMinuten(minuten(n.startDay, n.startTime) + (dauer > 0 ? dauer : 60));
  return { ...n, endDay: ende.tag, endTime: ende.zeit };
}

/** Eine frühere Uhrzeit als der Beginn heißt: am nächsten Tag (22:00 – 01:00).
 *  Ein Termin, der dadurch über Nacht ging, kommt genauso wieder zurück. */
export function endzeitSetzen(s: Zeitspanne, endTime: string): Zeitspanne {
  const folgetag = addDays(s.startDay, 1);
  const ueberNacht = s.endDay === folgetag && s.endTime <= s.startTime;
  if (s.endDay !== s.startDay && !ueberNacht) return { ...s, endTime };
  return { ...s, endTime, endDay: endTime <= s.startTime ? folgetag : s.startDay };
}

/** Der Endtag — nie vor dem Beginn; am selben Tag endet er frühestens danach. */
export function endtagSetzen(s: Zeitspanne, tag: string, allDay: boolean): Zeitspanne {
  const endDay = tag < s.startDay ? s.startDay : tag;
  if (allDay || endDay !== s.startDay || s.endTime > s.startTime) return { ...s, endDay };
  const ende = ausMinuten(minuten(s.startDay, s.startTime) + 60);
  return { ...s, endDay: ende.tag, endTime: ende.zeit };
}
