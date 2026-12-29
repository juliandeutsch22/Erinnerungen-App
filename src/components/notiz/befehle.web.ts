// befehle.web.ts — was Tasten, Leiste und Eingaberegeln mit dem Text tun.
import { chainCommands, joinBackward, selectNodeBackward, splitBlock, toggleMark } from 'prosemirror-commands';
import { InputRule } from 'prosemirror-inputrules';
import { Fragment, type Node, Slice } from 'prosemirror-model';
import { type Command, type EditorState, NodeSelection, Selection, TextSelection, type Transaction } from 'prosemirror-state';
import { addRowAfter, isInTable, selectedRect } from 'prosemirror-tables';

import type { Punktart } from '@/lib/notizForm';

import { schema } from './schema.web';

const N = schema.nodes;
const M = schema.marks;

/** Alle Zeilen, die die Auswahl berührt (ohne Tabellen). */
export function zeilenDerWahl(state: EditorState): { node: Node; pos: number }[] {
  const out: { node: Node; pos: number }[] = [];
  const { from, to } = state.selection;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type === N.table) return false;
    if (node.isTextblock) out.push({ node, pos });
    return !node.isTextblock;
  });
  return out;
}

/** Setzt die Art der gewählten Zeilen; haben sie sie schon alle, werden sie Text. */
export function alsArt(typ: 'absatz' | 'ueberschrift' | 'zitat' | 'punkt', attrs: { stufe?: number; form?: Punktart } = {}): Command {
  return (state, dispatch) => {
    const alle = zeilenDerWahl(state);
    if (alle.length === 0) return false;
    const ist = (n: Node) => n.type === N[typ] && Object.entries(attrs).every(([k, v]) => n.attrs[k] === v);
    const zurueck = typ !== 'absatz' && alle.every((x) => ist(x.node));
    const tr = state.tr;
    for (const { node, pos } of alle) {
      if (zurueck) tr.setNodeMarkup(pos, N.absatz, null);
      else if (typ === 'punkt') tr.setNodeMarkup(pos, N.punkt, { einzug: node.type === N.punkt ? node.attrs.einzug : '', done: false, nackt: false, form: attrs.form });
      else tr.setNodeMarkup(pos, N[typ], typ === 'ueberschrift' ? { stufe: attrs.stufe } : null);
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

const TIEFSTE = 5;
export const stufeVon = (einzug: string): number => Math.floor(einzug.replace(/\t/g, '  ').length / 2);

export function ruecke(richtung: 1 | -1): Command {
  return (state, dispatch) => {
    const alle = zeilenDerWahl(state).filter((x) => x.node.type === N.punkt);
    if (alle.length === 0) return false;
    const tr = state.tr;
    for (const { node, pos } of alle) {
      const e = node.attrs.einzug as string;
      const neu = richtung === 1 ? (stufeVon(e) < TIEFSTE ? `${e}  ` : e) : e.replace(/(\t| {1,2})$/, '');
      if (neu !== e) tr.setNodeMarkup(pos, undefined, { ...node.attrs, einzug: neu });
    }
    if (tr.docChanged) dispatch?.(tr.scrollIntoView());
    return true;
  };
}

export const linieEin: Command = (state, dispatch) => {
  if (isInTable(state)) return false;
  const { $from } = state.selection;
  const nach = $from.after(1);
  const leer = $from.parent.type === N.absatz && $from.parent.content.size === 0;
  const tr = leer ? state.tr.replaceWith($from.before(1), nach, [N.linie.create(), N.absatz.create()]) : state.tr.insert(nach, [N.linie.create(), N.absatz.create()]);
  const start = leer ? $from.before(1) : nach;
  tr.setSelection(TextSelection.create(tr.doc, start + 2));
  dispatch?.(tr.scrollIntoView());
  return true;
};

export const tabelleEin: Command = (state, dispatch) => {
  if (isInTable(state)) return false;
  const { $from } = state.selection;
  const zelle = () => N.table_cell.create(null, N.absatz.create());
  const reihe = () => N.table_row.create(null, [zelle(), zelle()]);
  const tabelle = N.table.create(null, [reihe(), reihe()]);
  const nach = $from.after(1);
  // Der Titel bleibt stehen, auch leer.
  const leer = $from.parent.type === N.absatz && $from.parent.content.size === 0 && $from.before(1) > 0;
  const start = leer ? $from.before(1) : nach;
  const tr = leer ? state.tr.replaceWith(start, nach, tabelle) : state.tr.insert(nach, tabelle);
  if (start + tabelle.nodeSize >= tr.doc.content.size) tr.insert(tr.doc.content.size, N.absatz.create());
  tr.setSelection(Selection.near(tr.doc.resolve(start + 4)));
  dispatch?.(tr.scrollIntoView());
  return true;
};

// ——— Enter und Löschen ———

const inTabelle: Command = (state, dispatch, view) => {
  if (!isInTable(state)) return false;
  // Eine Zelle ist eine Zeile: Enter geht in die Zelle darunter.
  const r = selectedRect(state);
  if (r.bottom === r.map.height) addRowAfter(state, dispatch);
  const s = view?.state ?? state;
  if (!view) return true;
  const q = selectedRect(s);
  const unten = Math.min(q.bottom, q.map.height - 1);
  const zelle = q.tableStart + q.map.map[unten * q.map.width + q.left];
  view.dispatch(s.tr.setSelection(Selection.near(s.doc.resolve(zelle + 2))).scrollIntoView());
  return true;
};

export const enter: Command = (state, dispatch, view) => {
  if (inTabelle(state, dispatch, view)) return true;
  const { selection } = state;
  if (selection instanceof NodeSelection) {
    const nach = selection.to;
    if (!selection.node.isBlock) return false;
    const tr = state.tr.insert(nach, N.absatz.create());
    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, nach + 1)).scrollIntoView());
    return true;
  }
  const tr: Transaction = state.tr;
  if (!selection.empty) tr.deleteSelection();
  const { $from } = tr.selection;
  const n = $from.parent;
  if (!n.isTextblock || $from.depth !== 1) return splitBlock(state, dispatch);
  const pos = $from.before();
  const leer = n.content.size === 0;
  if (n.type === N.absatz && n.textContent === '---' && $from.parentOffset === 3) {
    tr.replaceWith(pos, pos + n.nodeSize, [N.linie.create(), N.absatz.create()]).setSelection(TextSelection.create(tr.doc, pos + 2));
  } else if (leer && n.type === N.punkt && n.attrs.einzug) {
    tr.setNodeMarkup(pos, undefined, { ...n.attrs, einzug: (n.attrs.einzug as string).replace(/(\t| {1,2})$/, '') });
  } else if (leer && (n.type === N.punkt || n.type === N.zitat)) {
    tr.setNodeMarkup(pos, N.absatz, null);
  } else {
    const typ = n.type === N.ueberschrift ? N.absatz : n.type;
    const attrs = n.type === N.punkt ? { ...n.attrs, done: false, nackt: false } : null;
    // Am Anfang entsteht die neue Zeile davor, und diese bleibt, wie sie ist.
    if ($from.parentOffset === 0 && !leer) tr.insert(pos, typ.create(attrs));
    else tr.split($from.pos, 1, [{ type: typ, attrs }]);
  }
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** Am Zeilenanfang nimmt Löschen erst die Form weg, dann die Zeile. */
const formWeg: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0 || $from.depth !== 1) return false;
  const n = $from.parent;
  const pos = $from.before();
  if (n.type === N.punkt && n.attrs.einzug) return ruecke(-1)(state, dispatch);
  if (n.type !== N.absatz) {
    dispatch?.(state.tr.setNodeMarkup(pos, N.absatz, null).scrollIntoView());
    return true;
  }
  if (state.doc.resolve(pos).nodeBefore?.type === N.linie) {
    dispatch?.(state.tr.delete(pos - 1, pos).scrollIntoView());
    return true;
  }
  return false;
};
export const rueckschritt = chainCommands(formWeg, joinBackward, selectNodeBackward);

export const stil = (s: 'fett' | 'kursiv' | 'unter' | 'durch' | 'marker'): Command => toggleMark(M[s]);

// ——— Checklisten ———

function checkliste(state: EditorState, tun: (node: Node, pos: number, tr: Transaction) => void): Transaction {
  const tr = state.tr;
  // Von hinten: so bleiben die Stellen davor gültig.
  const alle: { node: Node; pos: number }[] = [];
  state.doc.forEach((node, pos) => void alle.push({ node, pos }));
  for (const { node, pos } of alle.reverse()) if (node.type === N.punkt && node.attrs.form === 'check') tun(node, pos, tr);
  return tr;
}
export const erledigteWeg: Command = (state, dispatch) => {
  const tr = checkliste(state, (n, pos, t) => n.attrs.done && t.delete(pos, pos + n.nodeSize));
  if (!tr.docChanged) return false;
  if (tr.doc.childCount === 0) tr.insert(0, N.absatz.create());
  dispatch?.(tr);
  return true;
};
export const alleOffen: Command = (state, dispatch) => {
  const tr = checkliste(state, (n, pos, t) => n.attrs.done && t.setNodeMarkup(pos, undefined, { ...n.attrs, done: false }));
  if (tr.docChanged) dispatch?.(tr);
  return tr.docChanged;
};
/** In jeder Checkliste rücken die erledigten Punkte (samt Unterpunkten) ans Ende. */
export const erledigteNachUnten: Command = (state, dispatch) => {
  const bloecke: Node[] = [];
  state.doc.forEach((n) => void bloecke.push(n));
  const istPunkt = (n?: Node) => n?.type === N.punkt && n.attrs.form === 'check';
  const ordne = (reihe: Node[]): Node[] => {
    const gruppen: Node[][] = [];
    const grund = Math.min(...reihe.map((n) => stufeVon(n.attrs.einzug)));
    for (const n of reihe) {
      if (gruppen.length === 0 || stufeVon(n.attrs.einzug) <= grund) gruppen.push([n]);
      else gruppen[gruppen.length - 1].push(n);
    }
    const innen = gruppen.map((g) => (g.length > 1 ? [g[0], ...ordne(g.slice(1))] : g));
    return [...innen.filter((g) => !g[0].attrs.done), ...innen.filter((g) => g[0].attrs.done)].flat();
  };
  const neu: Node[] = [];
  for (let i = 0; i < bloecke.length; ) {
    if (!istPunkt(bloecke[i])) {
      neu.push(bloecke[i++]);
      continue;
    }
    const reihe: Node[] = [];
    while (istPunkt(bloecke[i])) reihe.push(bloecke[i++]);
    neu.push(...ordne(reihe));
  }
  if (neu.every((n, i) => n === bloecke[i])) return false;
  dispatch?.(state.tr.replace(0, state.doc.content.size, new Slice(Fragment.from(neu), 0, 0)));
  return true;
};

// ——— Eingaberegeln ———

function zeilenregel(re: RegExp, tun: (tr: Transaction, pos: number, node: Node, m: RegExpMatchArray) => void): InputRule {
  return new InputRule(re, (state, m, start, end) => {
    const $s = state.doc.resolve(start);
    if ($s.depth !== 1 || ($s.parent.type !== N.absatz && $s.parent.type !== N.punkt)) return null;
    const tr = state.tr.delete(start, end);
    tun(tr, $s.before(), $s.parent, m);
    return tr;
  });
}
const alsPunkt = (form: Punktart) => (tr: Transaction, pos: number, node: Node) =>
  void tr.setNodeMarkup(pos, N.punkt, { form, einzug: node.type === N.punkt ? node.attrs.einzug : '', done: false, nackt: false });

const WORT = '\\p{L}\\p{N}';
function stilregel(z: string, s: 'fett' | 'kursiv' | 'unter' | 'durch' | 'marker'): InputRule {
  const e = z.replace(/[*]/g, '\\$&');
  const c = z[0] === '*' ? '\\*' : z[0];
  return new InputRule(new RegExp(`(^|[^${WORT}${c}])${e}([^${c}]+)${e}$`, 'u'), (state, m, start, end) => {
    if (/^\s|\s$/.test(m[2])) return null;
    const von = start + m[1].length;
    const innen = m[2].length;
    // Das letzte getippte Zeichen steht noch nicht im Text.
    const tr = state.tr.delete(von + z.length + innen, end).delete(von, von + z.length);
    return tr.addMark(von, von + innen, M[s].create()).removeStoredMark(M[s]);
  });
}

export const regeln: InputRule[] = [
  zeilenregel(/^(#{1,2})\s$/, (tr, pos, _, m) => void tr.setNodeMarkup(pos, N.ueberschrift, { stufe: m[1].length })),
  zeilenregel(/^[-*•]\s$/, alsPunkt('strich')),
  zeilenregel(/^(?:- )?\[ ?\]\s$/, alsPunkt('check')),
  zeilenregel(/^1[.)]\s$/, alsPunkt('nummer')),
  zeilenregel(/^>\s$/, (tr, pos) => void tr.setNodeMarkup(pos, N.zitat, null)),
  zeilenregel(/^(?:---|—-)\s$/, (tr, pos) => {
    tr.replaceWith(pos, pos + tr.doc.nodeAt(pos)!.nodeSize, [N.linie.create(), N.absatz.create()]);
    tr.setSelection(TextSelection.create(tr.doc, pos + 2));
  }),
  stilregel('**', 'fett'),
  stilregel('__', 'unter'),
  stilregel('~~', 'durch'),
  stilregel('==', 'marker'),
  stilregel('*', 'kursiv'),
];
