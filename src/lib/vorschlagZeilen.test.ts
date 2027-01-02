import { leseVorschlag } from './assistant';
import { anzahlVorschlaege, nurAbgewaehlte, nurGewaehlte, vorschlagZeilen } from './vorschlagZeilen';

const a = leseVorschlag({
  aufgaben: [{ titel: 'A' }, { titel: 'B' }],
  termine: [{ titel: 'T', datum: '2026-08-03' }],
  listen: [{ name: 'L' }],
  aenderungen: [{ handle: 'abc123', erledigt: true }],
  terminAenderungen: [{ handle: 'T-1', absagen: true }],
  notizAenderungen: [{ handle: 'N-1', papierkorb: true }],
  listenAenderungen: [{ name: 'G', papierkorb: true }],
  personen: [{ name: 'P' }],
  notizen: ['N'],
  ordner: [{ name: 'O' }],
  ordnerAenderungen: [{ name: 'Q', aufloesen: true }],
  tagAenderungen: [{ tag: 'h', entfernen: true }],
  checkliste: ['C'],
})!;

it('jede Zeile hat einen eigenen Schlüssel, und abgewählt fällt genau sie weg', () => {
  const zeilen = vorschlagZeilen(a, [], '2026-07-27');
  expect(new Set(zeilen.map((z) => z.key)).size).toBe(zeilen.length);
  expect(zeilen).toHaveLength(anzahlVorschlaege(a));
  for (const z of zeilen) {
    const rest = nurGewaehlte(a, new Set([z.key]));
    expect(anzahlVorschlaege(rest)).toBe(zeilen.length - 1);
    expect(vorschlagZeilen(rest, [], '2026-07-27').map((x) => x.titel)).not.toContain(z.titel);
    expect(vorschlagZeilen(nurAbgewaehlte(a, [z.key])!, [], '2026-07-27').map((x) => x.titel)).toEqual([z.titel]);
  }
});

it('nur Neues lässt sich im Schnell-Editor ändern', () => {
  const arten = vorschlagZeilen(a, [], '2026-07-27').filter((z) => z.editierbar).map((z) => z.art);
  expect(new Set(arten)).toEqual(new Set(['Aufgabe', 'Termin', 'Notiz']));
});
