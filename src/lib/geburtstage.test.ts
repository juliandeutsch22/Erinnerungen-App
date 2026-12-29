import type { Person } from '@/data/types';
import { geburtstageAm, geburtstageZumErinnern, geburtstagIn, geburtstagSatz, geburtstagText, istGeburtstag, leseGeburtstag, naechsterGeburtstag } from './geburtstage';
import { ERINNERUNG_VORGABE, terminMitteilungen } from './terminErinnerung';

const p = (name: string, geburtstag: string | null): Person => ({ id: name, name, note: null, geburtstag, sort: 0, createdAt: '' });

it('liest, was man tippt, und schreibt es wieder so hin', () => {
  const heute = '2026-12-29';
  expect(['12.5.1990', '12.05.90', '12. Mai 1990', '12.5.', '12. Mai', '29.2.', '3. Jänner 15', '1/3/2001'].map((t) => leseGeburtstag(t, heute))).toEqual([
    '1990-05-12', '1990-05-12', '1990-05-12', '--05-12', '--05-12', '--02-29', '2015-01-03', '2001-03-01',
  ]);
  // Den Tag gibt es nicht, er liegt in der Zukunft oder es ist gar keiner.
  expect(['31.4.', '29.2.2023', '1.1.2030', 'im Mai', '12.13.', ''].map((t) => leseGeburtstag(t, heute))).toEqual([null, null, null, null, null, null]);
  expect(['1990-05-12', '--05-02'].map(geburtstagText)).toEqual(['12.5.1990', '2.5.']);
  expect(['1990-05-12', '--05-12', '--13-01', '1990-5-1', null].map(istGeburtstag)).toEqual([true, true, false, false, false]);
});

it('der 29. Februar wird sonst am 28. gefeiert', () => {
  expect([geburtstagIn(2027, '--02-29'), geburtstagIn(2028, '2000-02-29')]).toEqual(['2027-02-28', '2028-02-29']);
});

it('findet, wer heute feiert, und wie alt er wird', () => {
  const alle = [p('Anna Berger', '1990-05-12'), p('Papa', '--05-12'), p('Ben', '2026-05-12'), p('Eva', '2030-05-12'), p('Leer', null)];
  expect(geburtstageAm(alle, '2026-05-12').map(geburtstagSatz)).toEqual(['Anna Berger wird 36', 'Papa hat Geburtstag', 'Ben hat Geburtstag']);
  // Steht er schon im Kalender, kommt er nicht doppelt; „Annabell“ ist nicht Anna.
  expect(geburtstageAm(alle, '2026-05-12', ['Geburtstag von Anna Berger', 'Papa abholen']).map((g) => g.person.name)).toEqual(['Papa', 'Ben']);
  expect(geburtstageAm([alle[0]], '2026-05-12', ['Annabells Geburtstag'])).toHaveLength(1);
});

it('der nächste kann erst im neuen Jahr sein', () => {
  expect(naechsterGeburtstag('1990-01-03', '2026-12-29')).toEqual({ tag: '2027-01-03', alter: 37, in: 5 });
  expect(naechsterGeburtstag('--12-29', '2026-12-29')).toEqual({ tag: '2026-12-29', alter: null, in: 0 });
});

it('meldet sich wie ein ganztägiger Termin und führt zur Person', () => {
  const plan = (wahl = {}) => terminMitteilungen(geburtstageZumErinnern([p('Anna', '1990-01-03')], '2026-12-29', 60, []), { ...ERINNERUNG_VORGABE, ...wahl }, new Date(2026, 11, 29, 8));
  expect(plan()).toEqual([expect.objectContaining({ at: +new Date(2027, 0, 3, 9), title: 'Anna wird 37', body: 'Heute', url: '/person/Anna' })]);
  expect(plan({ terminStill: ['geburtstage'] })).toEqual([]);
  expect(plan({ terminErinnerungen: { 'geburtstag:Anna': '2@09:00' } })[0].at).toBe(+new Date(2027, 0, 1, 9));
  expect(geburtstageZumErinnern([p('Anna', '1990-01-03')], '2026-12-29', 60, [{ title: 'Anna Geburtstag', start: new Date(2027, 0, 3) }])).toEqual([]);
});
