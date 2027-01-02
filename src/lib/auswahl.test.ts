import { kuerzeAuswahl } from './auswahl';

const alle = Array.from({ length: 45 }, (_, i) => `Notiz ${i + 1}`);

it('ohne Suchwort: die ersten, und wie viele fehlen', () => {
  const { zeige, mehr } = kuerzeAuswahl(alle, (x) => x, '');
  expect(zeige).toHaveLength(30);
  expect(mehr).toBe(15);
});

it('mit Suchwort kommt man auch an das, was hinter der Grenze liegt', () => {
  expect(kuerzeAuswahl(alle, (x) => x, 'notiz 44')).toEqual({ zeige: ['Notiz 44'], mehr: 0 });
});
