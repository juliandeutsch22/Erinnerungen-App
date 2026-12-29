// Was gespeichert ist, kommt durch den Editor unverändert wieder heraus.
import { schreibe, zeilen } from '@/lib/notizForm';

import { ausFragment, dokument } from './schema.web';

const rund = (s: string) => schreibe(ausFragment(dokument(zeilen(s)).content));

it.each([
  '',
  'Titel',
  'Titel\n\nText mit **fett** und *kursiv*, __unter__ ~~durch~~ ==marker==\n',
  '# A\n## B\n> Zitat\n---\n- [ ] offen\n- [x] zu\n- nackt\n  * tief\n1. eins\n2. zwei',
  'T\n| a | b |\n| --- | --- |\n| **c** | d \\| e |\nnach',
  'Siehe [Rom](stoa:notiz/abc#Tag%201) und [Web](https://a.at/x_y) #tag',
  '***beides*** **fett *und kursiv* weiter**',
  '24. Dezember\n\t- [ ] Tab',
])('%#', (s) => {
  expect(rund(s)).toBe(s);
});
