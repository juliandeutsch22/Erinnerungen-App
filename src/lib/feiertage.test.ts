import { feiertagAm, feiertageSuchen, naechsteFeiertage, ostersonntag } from './feiertage';

it('Ostern fällt richtig', () => {
  const soll = { 2000: '04-23', 2008: '03-23', 2019: '04-21', 2024: '03-31', 2026: '04-05', 2027: '03-28', 2028: '04-16', 2038: '04-25', 2049: '04-18' };
  for (const [j, t] of Object.entries(soll)) expect(ostersonntag(Number(j))).toBe(`${j}-${t}`);
});
it('die dreizehn Feiertage 2027', () => {
  expect(naechsteFeiertage('2027-01-01', 13).map((f) => `${f.tag} ${f.name}`)).toEqual([
    '2027-01-01 Neujahr', '2027-01-06 Heilige Drei Könige', '2027-03-29 Ostermontag', '2027-05-01 Staatsfeiertag', '2027-05-06 Christi Himmelfahrt',
    '2027-05-17 Pfingstmontag', '2027-05-27 Fronleichnam', '2027-08-15 Mariä Himmelfahrt', '2027-10-26 Nationalfeiertag', '2027-11-01 Allerheiligen',
    '2027-12-08 Mariä Empfängnis', '2027-12-25 Christtag', '2027-12-26 Stefanitag',
  ]);
  expect(feiertagAm('2027-03-26')).toBeNull(); // Karfreitag
});
it('zwei Feiertage an einem Tag', () => {
  expect(feiertagAm('2008-05-01')).toBe('Staatsfeiertag, Christi Himmelfahrt');
});
it('über den Jahreswechsel und in der Suche', () => {
  expect(naechsteFeiertage('2026-12-26', 2).map((f) => f.name)).toEqual(['Stefanitag', 'Neujahr']);
  expect(feiertageSuchen('Pfingst', '2026-12-29')).toEqual([{ tag: '2027-05-17', name: 'Pfingstmontag' }]);
  expect(feiertageSuchen('feiertag', '2026-12-29').length).toBe(13);
  expect(feiertageSuchen('n', '2026-12-29')).toEqual([]);
});
