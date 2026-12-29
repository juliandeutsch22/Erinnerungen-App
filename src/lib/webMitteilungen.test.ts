import type { Task } from '@/data/types';
import { ERINNERUNG_VORGABE } from './terminErinnerung';
import { faelligeMitteilungen, type Mitteilungswahl, planBauen } from './webMitteilungen';

const aus: Mitteilungswahl = { ...ERINNERUNG_VORGABE, summaryEnabled: false, summaryTime: '08:00', journalReminderEnabled: false, journalReminderTime: '21:00' };
const task = (o: Partial<Task>): Task => ({
  id: 'a', listId: 'default', title: 'Milch', note: null, dueDate: '2026-07-03', dueTime: '12:00', rrule: null,
  flagged: false, eventId: null, completedAt: null, notificationId: null, tags: [], subtasks: [],
  createdAt: '2026-07-01T08:00:00.000Z', sort: 0, ...o,
}) as Task;
const um = (h: number, m = 0, s = 0) => new Date(2026, 6, 3, h, m, s);

describe('faelligeMitteilungen', () => {
  it('meldet eine Aufgabe genau einmal, auch an der Grenze zweier Runden', () => {
    const runden = [[um(11, 59, 45), um(12)], [um(12), um(12, 0, 15)]] as const;
    expect(runden.map(([v, b]) => faelligeMitteilungen([task({})], [], aus, v, b).length)).toEqual([1, 0]);
  });

  it('schweigt bei Erledigtem, Gelöschtem und Wartendem', () => {
    const still = [task({ completedAt: 'x' }), task({ deletedAt: 'x' }), task({ waiting: true })];
    expect(faelligeMitteilungen(still, [], aus, um(11), um(13))).toEqual([]);
  });

  it('Schlummern klingelt später erneut — aber nicht für Erledigtes', () => {
    const s = [{ id: 'a', at: um(13).getTime() }];
    expect(faelligeMitteilungen([task({})], s, aus, um(12, 59), um(13))).toHaveLength(1);
    expect(faelligeMitteilungen([task({ completedAt: 'x' })], s, aus, um(12, 59), um(13))).toEqual([]);
  });

  it('Sammel- und Abend-Erinnerung nur, wenn gewählt; die Sammlung nie leer', () => {
    const an = { ...aus, summaryEnabled: true, journalReminderEnabled: true };
    const ohneZeit = task({ dueTime: null });
    expect(faelligeMitteilungen([ohneZeit], [], an, um(7, 59), um(8)).map((m) => m.body)).toEqual(['1 Ding für heute.']);
    expect(faelligeMitteilungen([], [], an, um(7, 59), um(8))).toEqual([]);
    expect(faelligeMitteilungen([], [], an, um(20, 59), um(21)).map((m) => m.title)).toEqual(['Abendbetrachtung']);
    expect(faelligeMitteilungen([ohneZeit], [], aus, um(7), um(22))).toEqual([]);
  });
});

it('Termine stehen im selben Plan wie Aufgaben', () => {
  const termin = { id: 't', key: 't', calendarId: 'k', title: 'Zahnarzt', location: null, allDay: false, start: um(12, 30), end: um(13) };
  const plan = planBauen([task({})], [], aus, um(8), [termin]);
  expect(plan.map((m) => m.title)).toEqual(expect.arrayContaining(['Milch', 'Zahnarzt']));
  expect(plan.find((m) => m.title === 'Zahnarzt')!.at).toBe(+um(12));
  expect(faelligeMitteilungen([], [], aus, um(11, 59), um(12), [termin])).toHaveLength(1);
});
