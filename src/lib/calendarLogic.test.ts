// calendarLogic.test.ts — Tages-Zuordnung von Terminen (lokale Kalendertage).
import type { List } from '@/data/types';
import { beginnSetzen, bucketEventsByDay, deadlinesByDay, endtagSetzen, endzeitSetzen, eventDays, eventTimeLabel, naechsteVorkommen } from './calendarLogic';

const ev = (start: string, end: string, allDay = false) => ({
  start: new Date(start),
  end: new Date(end),
  allDay,
});

describe('eventDays', () => {
  it('eintägiger Termin → ein Tag', () => {
    expect(eventDays(ev('2026-07-06T09:00:00', '2026-07-06T10:30:00'))).toEqual(['2026-07-06']);
  });

  it('mehrtägiger Termin → alle berührten Tage', () => {
    expect(eventDays(ev('2026-07-06T18:00:00', '2026-07-08T09:00:00'))).toEqual([
      '2026-07-06',
      '2026-07-07',
      '2026-07-08',
    ]);
  });

  it('Ende exakt Mitternacht zählt nicht als weiterer Tag (ganztägig exklusiv)', () => {
    expect(eventDays(ev('2026-07-06T00:00:00', '2026-07-07T00:00:00', true))).toEqual(['2026-07-06']);
  });
});

describe('bucketEventsByDay', () => {
  it('gruppiert pro Tag im Fenster, ganztägig zuerst, dann chronologisch', () => {
    const ganztags = { ...ev('2026-07-06T00:00:00', '2026-07-07T00:00:00', true), id: 'g' };
    const frueh = { ...ev('2026-07-06T08:00:00', '2026-07-06T09:00:00'), id: 'f' };
    const spaet = { ...ev('2026-07-06T15:00:00', '2026-07-06T16:00:00'), id: 's' };
    const ausserhalb = { ...ev('2026-08-01T08:00:00', '2026-08-01T09:00:00'), id: 'x' };
    const map = bucketEventsByDay([spaet, frueh, ganztags, ausserhalb], '2026-07-01', '2026-07-31');
    expect(map.get('2026-07-06')!.map((e) => (e as { id: string }).id)).toEqual(['g', 'f', 's']);
    expect(map.has('2026-08-01')).toBe(false);
  });
});

describe('eventTimeLabel', () => {
  it('eintägig / ganztägig / mehrtägig', () => {
    expect(eventTimeLabel(ev('2026-07-06T09:00:00', '2026-07-06T10:30:00'), '2026-07-06')).toBe('09:00 – 10:30');
    expect(eventTimeLabel(ev('2026-07-06T00:00:00', '2026-07-07T00:00:00', true), '2026-07-06')).toBe('Ganztägig');
    const multi = ev('2026-07-06T18:00:00', '2026-07-08T09:30:00');
    expect(eventTimeLabel(multi, '2026-07-06')).toBe('ab 18:00');
    expect(eventTimeLabel(multi, '2026-07-07')).toBe('Ganztägig');
    expect(eventTimeLabel(multi, '2026-07-08')).toBe('bis 09:30');
  });
});

describe('deadlinesByDay — Projekte im Kalender', () => {
  const list = (name: string, deadline: string | null, deletedAt: string | null = null): List => ({
    id: name, name, icon: 'inbox', color: '#2B5FA6', goal: null, deadline, deletedAt,
    sort: 0, createdAt: '2026-07-01T08:00:00.000Z',
  });

  it('bündelt Deadlines im Fenster nach Tag, alphabetisch', () => {
    const m = deadlinesByDay(
      [list('Umzug', '2026-08-01'), list('Auto', '2026-08-01'), list('Fern', '2026-12-01')],
      '2026-07-27',
      '2026-08-31',
    );
    expect(m.get('2026-08-01')?.map((l) => l.name)).toEqual(['Auto', 'Umzug']);
    expect(m.has('2026-12-01')).toBe(false); // außerhalb des Fensters
  });

  it('ignoriert Listen ohne Deadline und aus dem Papierkorb', () => {
    const m = deadlinesByDay(
      [list('Ohne', null), list('Gelöscht', '2026-08-01', '2026-07-20T10:00:00.000Z')],
      '2026-07-01',
      '2026-12-31',
    );
    expect(m.size).toBe(0);
  });
});

describe('Beginn und Ende im Termin-Bogen', () => {
  const s = { startDay: '2026-07-10', startTime: '10:00', endDay: '2026-07-10', endTime: '11:30' };
  it('verschiebt das Ende mit, die Dauer bleibt', () => {
    expect(beginnSetzen(s, { startTime: '14:00' }, false)).toEqual({ ...s, startTime: '14:00', endTime: '15:30' });
    expect(beginnSetzen(s, { startDay: '2026-07-12' }, false)).toEqual({ ...s, startDay: '2026-07-12', endDay: '2026-07-12' });
    expect(beginnSetzen(s, { startTime: '23:00' }, false)).toEqual({ ...s, startTime: '23:00', endDay: '2026-07-11', endTime: '00:30' });
  });
  it('hält die Dauer auch über die Zeitumstellung', () => {
    expect(beginnSetzen(s, { startDay: '2026-10-25', startTime: '01:00' }, false)).toMatchObject({ endDay: '2026-10-25', endTime: '02:30' });
  });
  it('ganztägig zählt in Tagen und endet nie vor dem Beginn', () => {
    const lang = { ...s, endDay: '2026-07-12' };
    expect(beginnSetzen(lang, { startDay: '2026-07-20' }, true).endDay).toBe('2026-07-22');
    expect(endtagSetzen(lang, '2026-07-01', true).endDay).toBe('2026-07-10');
  });
  it('geht über Nacht und wieder zurück', () => {
    const nacht = endzeitSetzen(s, '01:00');
    expect(nacht.endDay).toBe('2026-07-11');
    expect(endzeitSetzen(nacht, '12:00').endDay).toBe('2026-07-10');
  });
  it('lässt mehrtägige Termine beim Ändern der Endzeit in Ruhe', () => {
    expect(endzeitSetzen({ ...s, endDay: '2026-07-13' }, '09:00').endDay).toBe('2026-07-13');
  });
  it('zurück auf den Starttag ergibt keine negative Dauer', () => {
    expect(endtagSetzen({ ...s, endDay: '2026-07-11', endTime: '09:00' }, '2026-07-10', false)).toMatchObject({ endDay: '2026-07-10', endTime: '11:00' });
  });
});

describe('naechsteVorkommen', () => {
  const e = (id: string, tag: string) => {
    const [y, m, d] = tag.split('-').map(Number);
    return { id, allDay: false, start: new Date(y, m - 1, d, 10), end: new Date(y, m - 1, d, 11) };
  };
  it('je Serie das nächste, sonst das letzte', () => {
    const alle = [e('w', '2026-07-01'), e('w', '2026-07-08'), e('w', '2026-07-15'), e('w', '2026-07-22'), e('alt', '2026-06-01'), e('alt', '2026-06-08')];
    const out = naechsteVorkommen(alle, '2026-07-10');
    expect(out.map((x) => [x.id, x.start.getMonth() + 1, x.start.getDate()])).toEqual([['alt', 6, 8], ['w', 7, 15]]);
  });
  it('was heute war, gilt noch als heute', () => {
    expect(naechsteVorkommen([e('a', '2026-07-10'), e('a', '2026-07-17')], '2026-07-10')[0].start.getDate()).toBe(10);
  });
});
