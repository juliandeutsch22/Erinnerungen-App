// dayTimeline.test.ts — Termine + Aufgaben zu einem chronologischen Ablauf.
import type { Task } from '@/data/types';

import { buildDayTimeline, nowMarkerIndex, spalten } from './dayTimeline';
import type { DeviceEvent } from './deviceCalendar';

const DAY = '2026-07-15';

const ev = (h1: number, m1: number, h2: number, m2: number, title: string, allDay = false): DeviceEvent => ({
  key: title,
  id: title,
  calendarId: 'c',
  title,
  notes: null,
  location: null,
  allDay,
  start: new Date(2026, 6, 15, h1, m1),
  end: new Date(2026, 6, 15, h2, m2),
  recurring: false,
  native: {} as DeviceEvent['native'],
});

const task = (id: string, dueTime: string | null, dueDate: string | null = DAY): Task => ({
  id,
  listId: 'default',
  title: id,
  note: null,
  dueDate,
  dueTime,
  rrule: null,
  flagged: false,
  eventId: null,
  completedAt: null,
  notificationId: null,
  tags: [],
  subtasks: [],
  createdAt: '2026-07-15T08:00:00.000Z',
  sort: 0,
});

describe('buildDayTimeline', () => {
  it('verschmilzt Termine + Aufgaben chronologisch', () => {
    const events = [ev(9, 0, 10, 0, 'Meeting'), ev(14, 0, 14, 30, 'Anruf')];
    const tasks = [task('Bericht', '10:30'), task('Ohne', null), task('Morgen', '08:00', '2026-07-16')];
    const tl = buildDayTimeline(events, tasks, DAY);
    expect(tl.map((e) => e.time)).toEqual(['09:00', '10:30', '14:00']);
    expect(tl.map((e) => e.kind)).toEqual(['event', 'task', 'event']);
    expect(tl[0].end).toBe('10:00');
  });

  it('ganztägige Termine bleiben außen vor', () => {
    expect(buildDayTimeline([ev(0, 0, 23, 59, 'Urlaub', true)], [], DAY)).toEqual([]);
  });

  it('gleiche Zeit: Termin vor Aufgabe', () => {
    const tl = buildDayTimeline([ev(9, 0, 10, 0, 'E')], [task('T', '09:00')], DAY);
    expect(tl.map((e) => e.kind)).toEqual(['event', 'task']);
  });
});

describe('spalten', () => {
  const s = (events: DeviceEvent[], tasks: Task[] = []) => Object.fromEntries([...spalten(buildDayTimeline(events, tasks, DAY))].map(([k, v]) => [k, `${v.spalte}/${v.von}`]));
  it('was sich nicht überschneidet, hat die ganze Breite', () => {
    expect(s([ev(9, 0, 10, 0, 'A'), ev(10, 0, 11, 0, 'B')])).toEqual({ 'e:A': '0/1', 'e:B': '0/1' });
  });
  it('gleichzeitige liegen nebeneinander, freie Spalten werden wieder benutzt', () => {
    expect(s([ev(9, 0, 12, 0, 'A'), ev(9, 0, 10, 0, 'B'), ev(10, 0, 11, 0, 'C'), ev(13, 0, 14, 0, 'D')])).toEqual({ 'e:A': '0/2', 'e:B': '1/2', 'e:C': '1/2', 'e:D': '0/1' });
  });
  it('auch Aufgaben und ganz kurze Termine brauchen ihren Platz', () => {
    expect(s([ev(9, 0, 9, 5, 'Kurz')], [task('T', '09:15')])).toEqual({ 'e:Kurz': '0/2', 't:T': '1/2' });
  });
  it('bis Mitternacht heißt 24:00', () => {
    const spaet = { ...ev(22, 0, 23, 0, 'Fest'), end: new Date(2026, 6, 16, 2, 0) };
    expect(buildDayTimeline([spaet], [], DAY)[0]).toMatchObject({ time: '22:00', end: '24:00' });
  });
});

describe('nowMarkerIndex', () => {
  const tl = buildDayTimeline([ev(9, 0, 10, 0, 'A'), ev(14, 0, 15, 0, 'B')], [task('T', '11:00')], DAY);
  it('sitzt vor dem ersten Eintrag ab jetzt', () => {
    expect(nowMarkerIndex(tl, 8 * 60)).toBe(0); // vor allem
    expect(nowMarkerIndex(tl, 10 * 60)).toBe(1); // 10:00 → vor 11:00
    expect(nowMarkerIndex(tl, 20 * 60)).toBe(3); // nach allem → ans Ende
  });
});
