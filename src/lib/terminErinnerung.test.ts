import type { Task } from '@/data/types';
import {
  ausMinuten, auswahlMit, ERINNERUNG_VORGABE as V, erinnerungText, istVorlauf, terminMitteilungen, type TerminFuerMitteilung, VORLAUF_ZEIT, vorlaufFuer, vorlaufText, zeitpunkt,
} from './terminErinnerung';
import { kommendeTermine, nachMonat, vergangenes } from './vergangenes';

const termin = (o: Partial<TerminFuerMitteilung> = {}): TerminFuerMitteilung => ({
  id: 't1', key: 't1', calendarId: 'k', title: 'Zahnarzt', location: 'Hauptplatz 1\n1010 Wien', allDay: false,
  start: new Date(2026, 6, 3, 10), end: new Date(2026, 6, 3, 11), ...o,
});
const ganz = termin({ allDay: true, start: new Date(2026, 6, 3), end: new Date(2026, 6, 4) });
const VON = new Date(2026, 6, 1);

describe('welche Erinnerung gilt', () => {
  it('die Vorgabe, außer am Termin steht etwas anderes — auch „Keine“', () => {
    expect(vorlaufFuer(termin(), V)).toBe(30);
    expect(vorlaufFuer(ganz, V)).toBe('0@09:00');
    expect(vorlaufFuer(termin(), { ...V, terminErinnerungen: { t1: 60 } })).toBe(60);
    expect(vorlaufFuer(termin(), { ...V, terminErinnerungen: { t1: null } })).toBeNull();
  });

  it('stille Kalender und Termine mit eigenem Hinweis schweigen, bis man es anders wählt', () => {
    expect(vorlaufFuer(termin(), { ...V, terminStill: ['k'] })).toBeNull();
    expect(vorlaufFuer(termin({ klingeltSelbst: true }), V)).toBeNull();
    expect(vorlaufFuer(termin({ klingeltSelbst: true }), { ...V, terminStill: ['k'], terminErinnerungen: { t1: 5 } })).toBe(5);
  });

  it('eine Wahl für Uhrzeiten gilt nicht für ganze Tage', () => {
    expect(vorlaufFuer({ ...ganz }, { ...V, terminErinnerungen: { t1: 60 } })).toBe('0@09:00');
  });
});

it('ganze Tage zählen nach dem Kalender, auch über die Zeitumstellung', () => {
  // In Österreich wird am 28.3.2027 umgestellt; in jeder Zone bleibt die Uhrzeit.
  const start = new Date(2027, 2, 28, 10);
  expect(zeitpunkt({ allDay: false, start }, 1440)).toEqual(new Date(2027, 2, 27, 10));
  expect(zeitpunkt({ allDay: true, start: new Date(2027, 2, 29) }, '1@18:00')).toEqual(new Date(2027, 2, 28, 18));
  expect(zeitpunkt({ allDay: false, start }, 30)).toEqual(new Date(2027, 2, 28, 9, 30));
});

describe('was gemeldet wird', () => {
  it('Titel, wann und wo — und der Weg zum Termin', () => {
    const [m, ...rest] = terminMitteilungen([termin()], V, VON);
    expect(rest).toEqual([]);
    expect(m).toMatchObject({ at: +new Date(2026, 6, 3, 9, 30), title: 'Zahnarzt', url: '/termin/t1?tag=2026-07-03' });
    expect(m.body).toMatch(/^Heute, 10:00.*Hauptplatz 1$/);
  });

  it('nichts, was schon vorbei ist, und dieselbe Einladung nur einmal', () => {
    expect(terminMitteilungen([termin()], V, new Date(2026, 6, 3, 9, 30))).toEqual([]);
    expect(terminMitteilungen([termin(), termin({ id: 't2', key: 't2', calendarId: 'g', title: 'zahnarzt ' })], V, VON)).toHaveLength(1);
  });

  it('eine Serie meldet sich jedes Mal, der Reihe nach', () => {
    const mal = (d: number) => termin({ key: `t1-${d}`, start: new Date(2026, 6, d, 10), end: new Date(2026, 6, d, 11) });
    const m = terminMitteilungen([mal(10), mal(3)], V, VON);
    expect(m.map((x) => x.url.slice(-2))).toEqual(['03', '10']);
    expect(new Set(m.map((x) => x.tag)).size).toBe(2);
  });

  it('Kennungen, die der Server abschnitte, führen in den Kalender', () => {
    expect(terminMitteilungen([termin({ id: 'x'.repeat(400) })], V, VON)[0].url).toBe('/kalender');
  });
});

it('Texte und Werte', () => {
  expect(VORLAUF_ZEIT.map(vorlaufText)).toEqual([
    'Keine', 'Zum Beginn', '5 Min. vorher', '10 Min. vorher', '15 Min. vorher', '30 Min. vorher', '1 Std. vorher', '2 Std. vorher', '1 Tag vorher', '2 Tage vorher', '1 Woche vorher',
  ]);
  expect(vorlaufText('1@18:00')).toBe('Am Vortag, 18 Uhr');
  expect(auswahlMit(45, false).slice(5, 8)).toEqual([30, 45, 60]);
  expect([30, 0, null, '1@18:00'].every(istVorlauf)).toBe(true);
  expect([-1, 1.5, '1@25:00', '99@09:00', undefined, {}].some(istVorlauf)).toBe(false);
});

it('der Assistent rechnet in Minuten', () => {
  expect([ausMinuten(-1, false), ausMinuten(45, false), ausMinuten(60, true), ausMinuten(1440, true), ausMinuten(4320, true)]).toEqual([null, 45, '0@09:00', '1@18:00', '3@09:00']);
  expect(istVorlauf(ausMinuten(99_999_999, true))).toBe(true);
  expect(erinnerungText(-1, false)).toBe('ohne Erinnerung');
  expect(erinnerungText(60, false)).toBe('Erinnerung: 1 Std. vorher');
});

describe('Person: anstehend und vergangen', () => {
  const am = (id: string, m: number, d: number, tage = 0) => termin({ id, key: `${id}-${m}-${d}`, start: new Date(2026, m - 1, d, 10), end: new Date(2026, m - 1, d + tage, 11) });
  const aufgabe = (o: Partial<Task>) => ({ id: 'a', title: 'x', completedAt: null, expiresOn: null, ...o }) as Task;
  const heute = '2026-07-03';

  it('heute steht noch an, gestern ist vorbei, Mehrtägiges läuft noch', () => {
    const alle = [am('heute', 7, 3), am('gestern', 7, 2), am('reise', 7, 1, 4), am('bald', 7, 9)];
    expect(kommendeTermine(alle, heute).map((e) => e.id)).toEqual(['reise', 'heute', 'bald']);
    expect(vergangenes(alle, [], heute).map((e) => e.key)).toEqual(['gestern-7-2']);
  });

  it('von einer Serie das letzte Mal; Erledigtes und Verfallenes dazwischen, Offenes nicht', () => {
    const v = vergangenes([am('chor', 6, 1), am('chor', 6, 22), am('chor', 7, 6), am('arzt', 5, 4)], [
      aufgabe({ id: 'fertig', completedAt: '2026-06-28T10:00:00.000Z' }), aufgabe({ id: 'verfallen', expiresOn: '2026-06-10' }), aufgabe({ id: 'offen' }),
    ], heute);
    expect(v.map((e) => e.key)).toEqual(['fertig', 'chor-6-22', 'verfallen', 'arzt-5-4']);
    expect(nachMonat(v, heute).map((m) => `${m.label} ${m.eintraege.length}`)).toEqual(['Juni 3', 'Mai 1']);
    expect(nachMonat(v, '2027-01-01')[0].label).toBe('Juni 2026');
  });
});
