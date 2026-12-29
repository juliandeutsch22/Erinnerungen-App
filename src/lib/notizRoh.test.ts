import { rohBefehl, type RohBefehl, rohUmbruch } from './notizRoh';

// „|“ steht für den Cursor, zwei davon für eine Auswahl.
const an = (s: string, b: RohBefehl) => {
  const von = s.indexOf('¦');
  const rest = s.replace('¦', '');
  const zwei = rest.indexOf('¦');
  const r = rohBefehl({ text: rest.replace('¦', ''), von, bis: zwei === -1 ? von : zwei }, b);
  return r.von === r.bis ? `${r.text.slice(0, r.von)}¦${r.text.slice(r.von)}` : `${r.text.slice(0, r.von)}¦${r.text.slice(r.von, r.bis)}¦${r.text.slice(r.bis)}`;
};

it.each<[string, RohBefehl, string]>([
  ['ein ¦Wort¦ hier', 'fett', 'ein **¦Wort¦** hier'],
  ['ein **¦Wort¦** hier', 'fett', 'ein ¦Wort¦ hier'],
  ['ein Wo¦rt', 'kursiv', 'ein *¦Wort¦*'],
  ['ein ¦ Wort ¦', 'unter', 'ein  __¦Wort¦__ '],
  ['a ¦ b', 'fett', 'a ¦ b'],
  ['T\nMilch¦', 'check', 'T\n- [ ] Milch¦'],
  ['T\n- [ ] Milch¦', 'check', 'T\nMilch¦'],
  ['¦a\nb¦', 'nummer', '1. ¦a\n2. b¦'],
  ['* a¦', 'titel1', '# a¦'],
  ['* a¦', 'einruecken', '  * a¦'],
  ['  * a¦', 'ausruecken', '* a¦'],
  ['Text¦', 'einruecken', 'Text¦'],
  ['T\n¦\nx', 'linie', 'T\n---\n¦x'],
  ['T¦\nx', 'tabelle', 'T\n| ¦ |  |\n| --- | --- |\n|  |  |\nx'],
])('%s · %s', (s, b, soll) => {
  expect(an(s, b)).toBe(soll);
});

it('Enter führt die Liste fort', () => {
  expect(rohUmbruch('* a', 3)?.text).toBe('* a\n* ');
  expect(rohUmbruch('1. a', 4)?.text).toBe('1. a\n2. ');
  expect(rohUmbruch('* a\n* ', 6)?.text).toBe('* a\n');
  expect(rohUmbruch('Text', 4)).toBeNull();
});
