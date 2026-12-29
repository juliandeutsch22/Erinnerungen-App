// schema.web.ts — die Notiz als Dokument für ProseMirror: eine Zeile ist ein
// Block, so flach wie der gespeicherte Text (lib/notizForm.ts). Der Weg dorthin
// und zurück verliert nichts.
import { Fragment, type Mark, type Node, Schema } from 'prosemirror-model';
import { tableNodes } from 'prosemirror-tables';

import type { Punktart, Stil, Stueck, Zeile } from '@/lib/notizForm';

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    absatz: { group: 'block', content: 'inline*', parseDOM: [{ tag: 'p' }, { tag: 'div' }], toDOM: () => ['p', 0] },
    ueberschrift: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: { stufe: { default: 1 } },
      parseDOM: [{ tag: 'h2', attrs: { stufe: 1 } }, { tag: 'h3', attrs: { stufe: 2 } }],
      toDOM: (n) => [n.attrs.stufe === 1 ? 'h2' : 'h3', 0],
    },
    punkt: {
      group: 'block',
      content: 'inline*',
      defining: true,
      attrs: { form: { default: 'strich' }, einzug: { default: '' }, done: { default: false }, nackt: { default: false } },
      // Nur für die Zwischenablage: andere Programme sehen eine Liste.
      parseDOM: [{ tag: 'li[data-punkt]', getAttrs: (el) => JSON.parse(el.getAttribute('data-punkt') ?? '{}') as object }],
      toDOM: (n) => [n.attrs.form === 'nummer' ? 'ol' : 'ul', ['li', { 'data-punkt': JSON.stringify(n.attrs) }, 0]],
    },
    zitat: { group: 'block', content: 'inline*', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    linie: { group: 'block', atom: true, selectable: true, parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
    ...tableNodes({ tableGroup: 'block', cellContent: 'absatz', cellAttributes: {} }),
    text: { group: 'inline' },
    verweis: {
      group: 'inline',
      inline: true,
      atom: true,
      selectable: true,
      attrs: { ziel: {}, titel: { default: '' } },
      leafText: (n) => String(n.attrs.titel),
      parseDOM: [{ tag: 'span[data-ziel]', getAttrs: (el) => ({ ziel: el.getAttribute('data-ziel'), titel: el.textContent }) }],
      toDOM: (n) => ['span', { 'data-ziel': n.attrs.ziel }, n.attrs.titel],
    },
  },
  marks: {
    link: { inclusive: false, attrs: { href: {} }, parseDOM: [{ tag: 'a[href]', getAttrs: (el) => ({ href: el.getAttribute('href') }) }], toDOM: (m) => ['a', { href: m.attrs.href, rel: 'noopener' }, 0] },
    fett: { parseDOM: [{ tag: 'strong' }, { tag: 'b' }], toDOM: () => ['strong', 0] },
    kursiv: { parseDOM: [{ tag: 'em' }, { tag: 'i' }], toDOM: () => ['em', 0] },
    unter: { parseDOM: [{ tag: 'u' }], toDOM: () => ['u', 0] },
    durch: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] },
    marker: { parseDOM: [{ tag: 'mark' }], toDOM: () => ['mark', 0] },
  },
});

const N = schema.nodes;
export const STILE: Stil[] = ['fett', 'kursiv', 'unter', 'durch', 'marker'];

export const inhalt = (alle: Stueck[]): Fragment =>
  Fragment.from(
    alle.flatMap((x) => {
      if ('verweis' in x) return [N.verweis.create({ ziel: x.verweis, titel: x.titel })];
      if (!x.text) return [];
      const marks: Mark[] = (x.stile ?? []).map((s) => schema.marks[s].create());
      if (x.link) marks.push(schema.marks.link.create({ href: x.link }));
      return [schema.text(x.text, marks.reduce((a, m) => m.addToSet(a), [] as readonly Mark[]))];
    }),
  );

export function knoten(z: Zeile): Node {
  switch (z.art) {
    case 'absatz': return N.absatz.create(null, inhalt(z.stuecke));
    case 'ueberschrift': return N.ueberschrift.create({ stufe: z.stufe }, inhalt(z.stuecke));
    case 'zitat': return N.zitat.create(null, inhalt(z.stuecke));
    case 'punkt': return N.punkt.create({ form: z.form, einzug: z.einzug, done: z.done, nackt: !!z.nackt }, inhalt(z.stuecke));
    case 'linie': return N.linie.create();
    case 'tabelle': return N.table.create(null, z.reihen.map((r) => N.table_row.create(null, r.map((c) => N.table_cell.create(null, N.absatz.create(null, inhalt(c)))))));
  }
}
export const dokument = (alle: Zeile[]): Node => N.doc.create(null, alle.map(knoten));

/** `titelVon`: wie ein Verweis jetzt heißt. */
export function ausInhalt(n: Node, titelVon: (ziel: string, titel: string) => string = (_, t) => t): Stueck[] {
  const out: Stueck[] = [];
  n.forEach((k) => {
    if (k.type === N.verweis) {
      out.push({ verweis: k.attrs.ziel, titel: titelVon(k.attrs.ziel, k.attrs.titel) });
      return;
    }
    const stile = STILE.filter((s) => schema.marks[s].isInSet(k.marks));
    const link = schema.marks.link.isInSet(k.marks);
    out.push({ text: (k.text ?? '').replace(/[\r\n]+/g, ' '), ...(stile.length ? { stile } : {}), ...(link ? { link: link.attrs.href as string } : {}) });
  });
  return out;
}

export function zeileVon(n: Node, titelVon?: (ziel: string, titel: string) => string): Zeile {
  if (n.type === N.table) {
    const reihen: Stueck[][][] = [];
    n.forEach((r) => {
      const reihe: Stueck[][] = [];
      r.forEach((c) => reihe.push(c.firstChild ? ausInhalt(c.firstChild, titelVon) : []));
      reihen.push(reihe);
    });
    return { art: 'tabelle', reihen };
  }
  if (n.type === N.linie) return { art: 'linie' };
  const stuecke = ausInhalt(n, titelVon);
  if (n.type === N.ueberschrift) return { art: 'ueberschrift', stufe: n.attrs.stufe, stuecke };
  if (n.type === N.zitat) return { art: 'zitat', stuecke };
  if (n.type === N.punkt) return { art: 'punkt', form: n.attrs.form as Punktart, einzug: n.attrs.einzug, done: n.attrs.done, ...(n.attrs.nackt ? { nackt: true } : {}), stuecke };
  return { art: 'absatz', stuecke };
}

export function ausFragment(f: Fragment, titelVon?: (ziel: string, titel: string) => string): Zeile[] {
  const out: Zeile[] = [];
  const geh = (k: Node) => {
    // Ausgeschnittenes aus einer Tabelle kommt ohne sie an.
    if (k.type === N.table_row || k.type === N.table_cell) k.forEach(geh);
    else if (k.isInline) out.push({ art: 'absatz', stuecke: ausInhalt(N.absatz.create(null, k), titelVon) });
    else out.push(zeileVon(k, titelVon));
  };
  if (f.firstChild?.isInline) return [{ art: 'absatz', stuecke: ausInhalt(N.absatz.create(null, f), titelVon) }];
  f.forEach(geh);
  return out;
}
