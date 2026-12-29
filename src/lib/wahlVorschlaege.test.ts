import type { List, Note, Person, Task } from '@/data/types';

import { vorschlaege } from './wahlVorschlaege';

const n = (id: string, body: string, deletedAt: string | null = null) => ({ id, body, deletedAt }) as Note;
const u = {
  notes: [n('a', 'Rom\n# Tag eins\n#reise'), n('b', 'Romane'), n('c', 'Fromme Helene'), n('weg', 'Romulus', 'x'), n('ich', 'Meine\n# Romteil')],
  tasks: [{ id: 't', title: 'Rom buchen', completedAt: null, tags: ['reise', 'rom'] }, { id: 'z', title: 'Rom zu', completedAt: 'x', tags: [] }] as unknown as Task[],
  lists: [{ id: 'l', name: 'Urlaub' }] as List[],
  people: [{ id: 'p', name: 'Anna Roman' }] as Person[],
  termine: [{ id: 'e:1', title: 'Romflug' }],
  eigene: 'ich',
};
const namen = (art: 'notiz' | 'alles' | 'tag', q: string) => vorschlaege({ art, q, laenge: 0 }, u).map((v) => (v.art === 'tag' ? `#${v.tag}` : `${v.art}:${v.titel}`));

it('Notizen und ihre Abschnitte', () => {
  expect(namen('notiz', 'rom')).toEqual(['notiz:Rom', 'notiz:Romane', 'notiz:Fromme Helene', 'notiz:Rom › Tag eins', 'notiz:Meine › Romteil']);
  expect(namen('notiz', 'rom/tag')).toEqual(['notiz:Rom › Tag eins', 'neueNotiz:rom/tag']);
  expect(namen('notiz', '')).toEqual(['notiz:Rom', 'notiz:Romane', 'notiz:Fromme Helene']);
});
it('alles, das Beste zuerst', () => {
  expect(namen('alles', 'rom')).toEqual(['termin:Romflug', 'aufgabe:Rom buchen', 'notiz:Rom', 'notiz:Romane', 'person:Anna Roman', 'notiz:Fromme Helene']);
  expect(namen('alles', 'Neu')).toEqual(['neueNotiz:Neu', 'neueAufgabe:Neu']);
});
it('Tags aus Notizen und Aufgaben', () => {
  expect(namen('tag', 'r')).toEqual(['#reise', '#rom']);
  expect(namen('tag', 'rom')).toEqual([]);
});
