import { wahlIn } from './notizWahl';

it('öffnet, wo etwas gemeint ist', () => {
  expect(wahlIn('Siehe >>Rom')).toEqual({ art: 'notiz', q: 'Rom', laenge: 5 });
  expect(wahlIn('>>')).toEqual({ art: 'notiz', q: '', laenge: 2 });
  expect(wahlIn('mit @Anna Hu')).toEqual({ art: 'alles', q: 'Anna Hu', laenge: 8 });
  expect(wahlIn('@')).toEqual({ art: 'alles', q: '', laenge: 1 });
  expect(wahlIn('Beet #gar')).toEqual({ art: 'tag', q: 'gar', laenge: 4 });
});
it.each(['', 'a >> b', 'mail@x.at', 'um @ 5', '# Titel', 'C#', 'a>>b', '##x'])('bleibt zu: %s', (s) => {
  expect(wahlIn(s)).toBeNull();
});
