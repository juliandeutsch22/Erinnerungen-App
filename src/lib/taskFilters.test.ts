// taskFilters.test.ts — Smart-Filter (Tags/Flagge/Zeitraum) + Tag-Zählung.
import type { Task } from '@/data/types';
import { applyFilter, emptyFilter, filterGrund, subtaskProgress, tagCounts, taskMatchesQuery } from './taskFilters';

const TODAY = '2026-07-03';

function task(o: Partial<Task>): Task {
  return {
    id: Math.random().toString(36).slice(2),
    listId: 'default',
    title: 'T',
    note: null,
    dueDate: null,
    dueTime: null,
    rrule: null,
    flagged: false,
    eventId: null,
    completedAt: null,
    notificationId: null,
    tags: [],
    subtasks: [],
    createdAt: '2026-07-01T08:00:00.000Z',
    sort: 0,
    ...o,
  };
}

describe('applyFilter', () => {
  it('Tags sind UND-verknüpft, nur offene per Default', () => {
    const a = task({ id: 'a', tags: ['arbeit', 'dringend'] });
    const b = task({ id: 'b', tags: ['arbeit'] });
    const done = task({ id: 'c', tags: ['arbeit', 'dringend'], completedAt: '2026-07-02T10:00:00.000Z' });
    const f = { ...emptyFilter(), tags: ['arbeit', 'dringend'] };
    expect(applyFilter([a, b, done], f, TODAY).map((t) => t.id)).toEqual(['a']);
  });

  it('Flagge + Zeitraum überfällig', () => {
    const a = task({ id: 'a', flagged: true, dueDate: '2026-07-01' });
    const b = task({ id: 'b', flagged: false, dueDate: '2026-07-01' });
    const c = task({ id: 'c', flagged: true, dueDate: TODAY });
    const f = { ...emptyFilter(), flagged: true, range: 'overdue' as const };
    expect(applyFilter([a, b, c], f, TODAY).map((t) => t.id)).toEqual(['a']);
  });

  it('range undated: nur ohne Datum; includeCompleted zeigt Erledigte', () => {
    const a = task({ id: 'a' });
    const b = task({ id: 'b', dueDate: TODAY });
    const done = task({ id: 'c', completedAt: '2026-07-02T10:00:00.000Z' });
    expect(applyFilter([a, b, done], { ...emptyFilter(), range: 'undated' }, TODAY).map((t) => t.id)).toEqual(['a']);
    expect(
      applyFilter([a, b, done], { ...emptyFilter(), range: 'undated', includeCompleted: true }, TODAY).map((t) => t.id),
    ).toEqual(['a', 'c']);
  });
});

describe('tagCounts', () => {
  it('zählt und sortiert nach Häufigkeit', () => {
    const tasks = [task({ tags: ['arbeit'] }), task({ tags: ['arbeit', 'privat'] }), task({ tags: ['privat'] })];
    expect(tagCounts(tasks)).toEqual([
      { tag: 'arbeit', count: 2 },
      { tag: 'privat', count: 2 },
    ]);
  });
});

describe('subtaskProgress', () => {
  it('zählt erledigte Schritte', () => {
    expect(subtaskProgress([{ id: '1', title: 'a', done: true }, { id: '2', title: 'b', done: false }])).toEqual({
      done: 1,
      total: 2,
    });
    expect(subtaskProgress([])).toEqual({ done: 0, total: 0 });
  });
});

describe('taskMatchesQuery', () => {
  it('trifft Titel und Notiz', () => {
    expect(taskMatchesQuery(task({ title: 'Wocheneinkauf' }), 'einkauf')).toBe(true);
    expect(taskMatchesQuery(task({ note: 'Milch und Brot' }), 'brot')).toBe(true);
  });

  it('trifft Tags — auch wenn der Titel den Begriff NICHT enthält', () => {
    expect(taskMatchesQuery(task({ title: 'Flug buchen', tags: ['urlaub'] }), 'urlaub')).toBe(true);
  });

  it('trifft Unteraufgaben-Titel', () => {
    expect(taskMatchesQuery(task({ title: 'Packen', subtasks: [{ id: 's', title: 'Reisepass', done: false }] }), 'reisepass')).toBe(true);
  });

  it('kein Treffer, wenn nichts passt; leere Query trifft nie', () => {
    expect(taskMatchesQuery(task({ title: 'Anrufen', tags: ['büro'] }), 'urlaub')).toBe(false);
    expect(taskMatchesQuery(task({ title: 'Anything' }), '')).toBe(false);
  });
});

describe('filterGrund — WARUM ist die Ausbeute leer?', () => {
  // „Passe die Kriterien an" war die alte Antwort: sie schiebt dem Nutzer die
  // Arbeit zu und sagt nicht, welches der vier Kriterien alles wegräumt.
  const offen = task({ id: 'o', title: 'Offen', tags: ['arbeit'] });
  const erledigt = task({ id: 'e', title: 'Erledigt', completedAt: '2026-07-02T10:00:00.000Z' });
  const geplant = task({ id: 'g', title: 'Geplant', dueDate: '2026-09-01' });

  it('sagt es geradeheraus, wenn es GAR keine Aufgaben gibt', () => {
    expect(filterGrund([], emptyFilter(), TODAY)).toEqual({ art: 'keine-aufgaben' });
  });

  it('benennt die Schlagwörter, wenn nur sie im Weg stehen', () => {
    expect(filterGrund([offen], { ...emptyFilter(), tags: ['urlaub'] }, TODAY)).toEqual({
      art: 'kriterium',
      feld: 'tags',
    });
  });

  it('benennt die Flagge', () => {
    expect(filterGrund([offen], { ...emptyFilter(), flagged: true }, TODAY)).toEqual({
      art: 'kriterium',
      feld: 'flagged',
    });
  });

  it('benennt den Zeitraum', () => {
    expect(filterGrund([geplant], { ...emptyFilter(), range: 'today' }, TODAY)).toEqual({
      art: 'kriterium',
      feld: 'range',
    });
  });

  it('benennt die ausgeblendeten Erledigten — der Fall, der am meisten verwirrt', () => {
    expect(filterGrund([erledigt], emptyFilter(), TODAY)).toEqual({ art: 'kriterium', feld: 'erledigte' });
  });

  it('sagt „zusammen", wenn kein EINZELNES Lockern hilft', () => {
    // Weder ohne Tag noch ohne Flagge gäbe es einen Treffer — erst beides.
    const nur = task({ id: 'n', tags: ['arbeit'], flagged: false });
    const g = filterGrund([nur], { ...emptyFilter(), tags: ['urlaub'], flagged: true }, TODAY);
    expect(g).toEqual({ art: 'zusammen' });
  });

  it('zählt ein UNBENUTZTES Kriterium nie als schuldig', () => {
    // Der Zeitraum steht auf „alle" — er kann nichts wegnehmen, also darf er
    // auch nicht genannt werden.
    const g = filterGrund([offen], { ...emptyFilter(), tags: ['urlaub'] }, TODAY);
    expect(g).toEqual({ art: 'kriterium', feld: 'tags' });
  });
});

it('ordnet nach Fälligkeit, Undatiertes danach, Erledigtes zuletzt', () => {
  const xs = [
    task({ id: 'ohne' }),
    task({ id: 'fertig', completedAt: '2026-07-01T10:00:00.000Z', dueDate: '2026-06-01' }),
    task({ id: 'spaeter', dueDate: '2026-07-09' }),
    task({ id: 'frueh', dueDate: '2026-07-04', dueTime: '08:00' }),
    task({ id: 'tags', dueDate: '2026-07-04' }),
  ];
  expect(applyFilter(xs, { ...emptyFilter(), includeCompleted: true }, TODAY).map((t) => t.id)).toEqual(['frueh', 'tags', 'spaeter', 'ohne', 'fertig']);
});
