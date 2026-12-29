import {
  abschnitte, alsMarkdown, alsVerweis, aufgabeVon, ausMarkdown, erwaehnt, klartext, klarzeile, nurText, mitAufgabenStand, schreibe, stuecke, tagErsetzen, tagsDazu, umgeschrieben,
  tagsVon, tagStellen, verweisUmhaengen, zeilen, type Stil, type Stueck, type Zeile, zielText, zielVon, gleicheStuecke,
} from './notizForm';

const rund = (s: string) => schreibe(zeilen(s));

describe('was gelesen wird, wird genauso geschrieben', () => {
  it.each([
    '', '\n\n', 'Titel\nText\n\nmehr', 'Rezept\n- Mehl\n- [ ] Eier\n  - [x] Butter\n', '- ', '- [ ] ', '* a\n  * b\n* c',
    '1. eins\n2. zwei\n  1. innen\n  2. innen\n3. drei', '24. Dezember\n25. Dezember', '2026. Jahr', '# H\n## U\n### kein', '#tag im Text',
    '> Zitat\n---\nEnde', '-- x\n----\n- - x', 'a * b * c = 5*3*2', 'snake_case_name __init__ ok', '**fett** und *kursiv*, ~~weg~~ ==gelb== __u__',
    '***beides***', '*', '**', 'https://a.at/x_y_z__a__b*c', '[Text](https://a.at/x_(y))', '[Anna](stoa:person/p1) kommt', '[ohne ziel] (nix)',
    '| a | b |\n| --- | --- |\n| 1 | **x** |', '| kein | Trenner |\nText', '  eingerückt', '\tTab\tmitte', 'Preis: 5€ == 5 €',
    '1. Mai\n2. Mai', '3. zuerst', '- [X] groß', '- [ ]ohne Abstand', '==a== ==b==', '(*so*)', '„*so*“', 'Ende mit Leerzeichen  ',
  ])('%j', (s) => expect(rund(s)).toBe(s));

  it('Zufall: Form und Text überstehen jede Runde', () => {
    let saat = 7;
    const w = (n: number) => (saat = (saat * 1103515245 + 12345) % 2147483648) % n;
    const worte = ['a', 'Haus', ' ', '  ', '*', '**', '_', '__', '==', '~~', '#x', '[', ']', '(', ')', '\\', '|', '1. ', '- ', '- [ ] ', '* ', '> ', '# ', '---', 'ü', '.', 'https://a.at/_x_', '\n', '\n', 'b c'];
    for (let i = 0; i < 6000; i++) {
      const s = Array.from({ length: 1 + w(9) }, () => worte[w(worte.length)]).join('');
      const eins = rund(s);
      expect({ s, r: zeilen(eins).map(normal) }).toEqual({ s, r: zeilen(s).map(normal) });
      expect(rund(eins)).toBe(eins);
    }
  });

  it('Zufall: jede Auszeichnung lässt sich schreiben, ohne dass Text verloren geht', () => {
    let saat = 3;
    const w = (n: number) => (saat = (saat * 1103515245 + 12345) % 2147483648) % n;
    const alleStile: Stil[] = ['fett', 'kursiv', 'unter', 'durch', 'marker'];
    const worte = ['a', 'Haus ', ' b', ' ', '*', 'x_y', '[z]', '1. ', '- ', '\\', 'ü!', '#t'];
    for (let i = 0; i < 6000; i++) {
      const st: Stueck[] = Array.from({ length: 1 + w(5) }, () => ({ text: worte[w(worte.length)], stile: alleStile.filter(() => w(4) === 0) }));
      const x: Zeile = { art: 'absatz', stuecke: st };
      const wieder = zeilen(schreibe([x]));
      expect(wieder).toHaveLength(1);
      expect(wieder[0].art).toBe('absatz');
      const t = (wieder[0] as { stuecke: Stueck[] }).stuecke.map((y) => ('text' in y ? y.text : '')).join('');
      expect({ st, t }).toEqual({ st, t: st.map((y) => ('text' in y ? y.text : '')).join('') });
    }
  });

  it('Zufall: Stile auf ganzen Wörtern bleiben genau so', () => {
    let saat = 11;
    const w = (n: number) => (saat = (saat * 1103515245 + 12345) % 2147483648) % n;
    const alleStile: Stil[] = ['fett', 'kursiv', 'unter', 'durch', 'marker'];
    const worte = ['Haus', 'a b', 'ü!', '„so“', '(x)', '3 * 4', 'x_y'];
    let da = 0;
    for (let i = 0; i < 4000; i++) {
      const st: Stueck[] = Array.from({ length: 1 + w(5) }, () => ({ text: `${worte[w(worte.length)]} `, stile: alleStile.filter(() => w(3) === 0) }));
      const [z] = zeilen(schreibe([{ art: 'absatz', stuecke: st }]));
      if (gleicheStuecke((z as { stuecke: Stueck[] }).stuecke, st)) da += 1;
      else if (da < i - 20) throw new Error(JSON.stringify(st) + schreibe([{ art: 'absatz', stuecke: st }]));
    }
    expect(da / 4000).toBeGreaterThan(0.99);
  });
});
/** Nebeneinander Gleiches zusammengefasst — nur das zählt. */
function normal(z: Zeile): unknown {
  const eins = (a: Stueck[]) => a.reduce<Stueck[]>((o, x) => {
    const v = o[o.length - 1];
    if (v && 'text' in v && 'text' in x && gleicheStuecke([{ ...v, text: 'a' }], [{ ...x, text: 'a' }])) o[o.length - 1] = { ...v, text: v.text + x.text };
    else o.push('text' in x && x.stile ? { ...x, stile: [...x.stile].sort() } : x);
    return o;
  }, []);
  if (z.art === 'tabelle') return { ...z, reihen: z.reihen.map((r) => r.map(eins)) };
  return z.art === 'linie' ? z : { ...z, stuecke: eins(z.stuecke) };
}

it('was nur so aussieht, bleibt Text', () => {
  for (const t of ['# kein Kopf', '- kein Punkt', '* auch nicht', '> nein', '---', '1. nein', '| a | b |', '*so*', '[x](https://a.at)', '| --- | --- |']) {
    const alle: Zeile[] = [{ art: 'absatz', stuecke: [{ text: t }] }, { art: 'absatz', stuecke: [{ text: '| --- | --- |' }] }];
    expect(zeilen(schreibe(alle)).map((z) => [z.art, 'stuecke' in z && nurText(z.stuecke)])).toEqual([['absatz', t], ['absatz', '| --- | --- |']]);
  }
});

it('nach einer Tabelle bleibt getrennt, was getrennt war', () => {
  const t: Zeile = { art: 'tabelle', reihen: [[[{ text: 'a|b' }], [{ text: 'c\\' }]]] };
  const r = zeilen(schreibe([t, { art: 'absatz', stuecke: [{ text: '| x |' }] }, t, t]));
  expect(r.map((z) => z.art)).toEqual(['tabelle', 'absatz', 'tabelle', 'absatz', 'tabelle']);
  expect(klarzeile('x')).toBe('x');
  expect((r[0] as { reihen: Stueck[][][] }).reihen[0].map(nurText)).toEqual(['a|b', 'c\\']);
});

it('liest Stile, Links und Verweise', () => {
  expect(stuecke('**a *b***')).toEqual([{ text: 'a ', stile: ['fett'] }, { text: 'b', stile: ['fett', 'kursiv'] }]);
  expect(stuecke('mit [Anna \\] B](stoa:person/p%2F1) um 5')).toEqual([{ text: 'mit ' }, { verweis: 'person/p%2F1', titel: 'Anna ] B' }, { text: ' um 5' }]);
  const z = { art: 'termin' as const, id: 'a/b (1)#x', abschnitt: 'Zu tun (heute)' };
  expect(zielVon(zielText(z))).toEqual(z);
  expect(stuecke(alsVerweis(z, 'T [1]'))).toEqual([{ verweis: zielText(z), titel: 'T [1]' }]);
});

it('Klartext, Markdown und zurück', () => {
  const body = 'Reise\n## Packen\n- [x] **Zelt**\n* Karte\n1. los\n2. [Anna](stoa:person/1) holen\n---\n| a | b |\n| --- | --- |\n| 1 | 2 |';
  expect(klartext(body)).toBe('Reise\nPacken\n☑ Zelt\n• Karte\n1. los\n2. Anna holen\n———\na\tb\n1\t2');
  expect(alsMarkdown(body)).toContain('# Reise');
  expect(alsMarkdown(body)).toContain('### Packen\n- [x] **Zelt**\n- Karte');
  expect(alsMarkdown(body)).not.toContain('stoa:');
  expect(ausMarkdown('### Plan\n- a\n  - b\n* [x] c\n1. x\n1. y\n***\n__fett__ ☐ x\n☑ da')).toBe('## Plan\n* a\n  * b\n- [x] c\n1. x\n2. y\n---\n**fett** ☐ x\n- [x] da');
  expect(klarzeile('- [x] **a** #b')).toBe('a #b');
  expect(klarzeile('| a | **b** |')).toBe('a · b');
});

it('Tags: finden, umbenennen, lösen', () => {
  const b = 'Idee #Garten\n- [ ] Rasen (#garten) #2026 #haus-bau-, a#b https://x.at/#garten';
  expect(tagsVon(b)).toEqual(['garten', 'haus-bau']);
  expect(tagsVon('# Kopf')).toEqual([]);
  expect(tagErsetzen(b, 'garten', 'grün')).toBe('Idee #grün\n- [ ] Rasen (#grün) #2026 #haus-bau-, a#b https://x.at/#garten');
  expect(tagErsetzen('a #weg b', 'weg', null)).toBe('a weg b');
  expect(tagStellen('x #ab')).toEqual([{ von: 2, bis: 5, tag: 'ab' }]);
});

it('Erwähnungen, Umzug, Abschnitte und Aufgaben als Punkte', () => {
  const b = `T\n${alsVerweis({ art: 'termin', id: 'e1' }, 'Zahnarzt')} ${alsVerweis({ art: 'termin', id: 'e1', abschnitt: 'x' }, 'Z')}`;
  expect(erwaehnt(b, { art: 'termin', id: 'e1' })).toBe(true);
  expect(erwaehnt(b, { art: 'termin', id: 'e' })).toBe(false);
  const um = verweisUmhaengen(b, 'termin', 'e1', 'neu');
  expect(erwaehnt(um, { art: 'termin', id: 'e1' })).toBe(false);
  expect(um).toContain('stoa:termin/neu#x');
  expect(abschnitte('T\n# A\nx\n## **B**')).toEqual(['A', 'B']);
  const mit = `T\n- [ ] ${alsVerweis({ art: 'aufgabe', id: 'a' }, 'Mehl')}\n- [ ] dazu ${alsVerweis({ art: 'aufgabe', id: 'a' }, 'Mehl')}`;
  expect(aufgabeVon(stuecke(alsVerweis({ art: 'aufgabe', id: 'a' }, 'Mehl')))).toBe('a');
  expect(mitAufgabenStand(mit, () => true).split('\n').map((z) => z.slice(0, 5))).toEqual(['T', '- [x]', '- [ ]']);
});

it('Tags kommen ans Ende und verschwinden aus reinen Tag-Zeilen ganz', () => {
  expect(tagsDazu('Titel', ['Garten'])).toBe('Titel\n\n#garten');
  expect(tagsDazu('Titel\n\n#garten', ['garten', 'haus'])).toBe('Titel\n\n#garten #haus');
  expect(tagsDazu('#garten', ['haus'])).toBe('#garten\n\n#haus');
  expect(tagErsetzen('Titel\n\n#garten #haus', 'garten', null)).toBe('Titel\n\n#haus');
  expect(tagErsetzen('Titel\n\n#garten', 'garten', null)).toBe('Titel');
  expect(tagErsetzen('Titel\n#haus  #x\n', 'garten', null)).toBe('Titel\n#haus  #x\n');
});

it('was der Assistent stehen ließ, behält seine Schreibweise', () => {
  expect(umgeschrieben('Titel\n- Milch\n- Brot\n__unter__', 'Titel\n- Milch\n__unter__')).toBe('Titel\n- Milch\n* Brot\n__unter__');
});
