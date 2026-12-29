// zustand.web.ts — was neben dem Text gilt: zugeklappte Abschnitte, Treffer der
// Suche, die offene Auswahl, und wie all das (samt Tags und Adressen) gezeichnet
// wird. Nichts davon steht in der Notiz.
import type { Node } from 'prosemirror-model';
import { Plugin, PluginKey, TextSelection, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

import { tagStellen, zaehler } from '@/lib/notizForm';
import { type Wahl, wahlIn } from '@/lib/notizWahl';

import { stufeVon } from './befehle.web';
import { schema } from './schema.web';

const N = schema.nodes;
/** Hält Atome im Text gleich lang wie im Dokument. */
const ATOM = '\ufffc';

type Stelle = { von: number; bis: number };
export type Neben = {
  zu: Set<number>;
  q: string;
  treffer: Stelle[];
  an: number;
  wahl: (Wahl & { von: number }) | null;
  /** Mit Escape geschlossen: bleibt zu, solange dort weitergeschrieben wird. */
  abgelehnt: number | null;
  decos: DecorationSet;
};
type Meta = Partial<{ klappe: number; klappen: number[]; suche: string; zeige: number; wahlZu: boolean }>;
export const nebenKey = new PluginKey<Neben>('neben');
export const merke = (tr: Transaction, m: Meta) => tr.setMeta(nebenKey, m);

/** Was unter einer zugeklappten Überschrift liegt. */
export function verborgen(doc: Node, zu: Set<number>): (Stelle & { kopf: number })[] {
  const out: (Stelle & { kopf: number })[] = [];
  let offen: { stufe: number; kopf: number } | null = null;
  doc.forEach((n, pos, i) => {
    if (n.type === N.ueberschrift && (!offen || n.attrs.stufe <= offen.stufe)) {
      offen = i > 0 && zu.has(pos) ? { stufe: n.attrs.stufe, kopf: pos } : null;
      return;
    }
    if (offen) out.push({ von: pos, bis: pos + n.nodeSize, kopf: offen.kopf });
  });
  return out;
}

/** Zugeklappt merkt sich die App am Namen: die Stelle ändert sich mit dem Text. */
export function kopfSchluessel(doc: Node): Map<number, string> {
  const wieoft = new Map<string, number>();
  const out = new Map<number, string>();
  doc.forEach((n, pos, i) => {
    if (n.type !== N.ueberschrift || i === 0) return;
    const t = n.textContent.trim();
    const k = wieoft.get(t) ?? 0;
    wieoft.set(t, k + 1);
    out.set(pos, `${k}|${t}`);
  });
  return out;
}

function finde(doc: Node, q: string): Stelle[] {
  const suche = q.trim().toLowerCase();
  if (!suche) return [];
  const out: Stelle[] = [];
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true;
    // Ein Verweis zählt als ein Zeichen; sein Titel wird eigens geprüft.
    const t = n.textBetween(0, n.content.size, undefined, ATOM).toLowerCase();
    for (let i = t.indexOf(suche); i !== -1; i = t.indexOf(suche, i + suche.length)) out.push({ von: pos + 1 + i, bis: pos + 1 + i + suche.length });
    n.forEach((k, ab) => {
      if (k.type === N.verweis && String(k.attrs.titel).toLowerCase().includes(suche)) out.push({ von: pos + 1 + ab, bis: pos + 2 + ab });
    });
    return false;
  });
  return out.sort((a, b) => a.von - b.von);
}

const ADRESSE = /https?:\/\/[^\s<>"„“]*[^\s<>"„“.,;:!?)\]]/g;

function zeichne(doc: Node, s: Pick<Neben, 'zu' | 'treffer' | 'an'>): DecorationSet {
  const d: Decoration[] = [];
  const z = zaehler();
  doc.forEach((n, pos, i) => {
    const klasse: string[] = [];
    const attrs: Record<string, string> = {};
    if (i === 0 && (n.type === N.absatz || n.type === N.ueberschrift)) klasse.push('nf-titel');
    if (n.isTextblock && n.content.size === 0 && i === doc.childCount - 1 && i < 2 && n.type === N.absatz) {
      klasse.push('nf-leer');
      attrs['data-platzhalter'] = i === 0 ? 'Titel' : 'Notiz';
    }
    if (n.type === N.punkt) {
      const e = n.attrs.einzug as string;
      const nr = z.naechste(e);
      z.punkt(e, n.attrs.form === 'nummer');
      attrs.style = `--tiefe:${stufeVon(e)};${n.attrs.form === 'nummer' ? `--nr:"${nr}."` : ''}`;
    } else z.ende();
    if (n.type === N.ueberschrift && i > 0 && s.zu.has(pos)) klasse.push('nf-zu');
    if (klasse.length || attrs.style) d.push(Decoration.node(pos, pos + n.nodeSize, { ...attrs, class: klasse.join(' ') }));
  });
  for (const v of verborgen(doc, s.zu)) d.push(Decoration.node(v.von, v.bis, { class: 'nf-weg' }));
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true;
    const t = n.textBetween(0, n.content.size, undefined, ATOM);
    if (t.includes('#')) for (const x of tagStellen(t)) d.push(Decoration.inline(pos + 1 + x.von, pos + 1 + x.bis, { class: 'nf-tag', 'data-tag': x.tag }));
    if (t.includes('://')) for (const m of t.matchAll(ADRESSE)) d.push(Decoration.inline(pos + 1 + m.index, pos + 1 + m.index + m[0].length, { class: 'nf-link', 'data-href': m[0] }));
    return false;
  });
  s.treffer.forEach((t, i) => d.push(Decoration.inline(t.von, t.bis, { class: i === s.an ? 'nf-treffer nf-hier' : 'nf-treffer' })));
  return DecorationSet.create(doc, d);
}

export const neben = (zuerst: (doc: Node) => Set<number>) =>
  new Plugin<Neben>({
    key: nebenKey,
    state: {
      init: (_, state) => {
        const s = { zu: zuerst(state.doc), q: '', treffer: [], an: -1, wahl: null, abgelehnt: null };
        return { ...s, decos: zeichne(state.doc, s) };
      },
      apply(tr, alt, _, state) {
        const m = (tr.getMeta(nebenKey) ?? {}) as Meta;
        let s = alt;
        if (tr.docChanged) {
          const zu = new Set<number>();
          for (const p of alt.zu) {
            const r = tr.mapping.mapResult(p, 1);
            if (!r.deletedAfter && tr.doc.nodeAt(r.pos)?.type === N.ueberschrift) zu.add(r.pos);
          }
          s = { ...s, zu, abgelehnt: s.abgelehnt === null ? null : tr.mapping.map(s.abgelehnt, -1), treffer: s.q ? finde(tr.doc, s.q) : [] };
          s.an = Math.min(s.an, s.treffer.length - 1);
        }
        if (m.klappe !== undefined) {
          const zu = new Set(s.zu);
          if (!zu.delete(m.klappe)) zu.add(m.klappe);
          s = { ...s, zu };
        }
        if (m.klappen) s = { ...s, zu: new Set(m.klappen) };
        if (m.suche !== undefined) s = { ...s, q: m.suche, treffer: finde(tr.doc, m.suche), an: -1 };
        if (m.zeige !== undefined) s = { ...s, an: m.zeige };
        if (s !== alt) s = { ...s, decos: zeichne(tr.doc, s) };

        // Die Auswahl öffnet sich nur beim Schreiben, nicht beim Hintippen.
        const { selection } = state;
        let wahl: Neben['wahl'] = null;
        if (selection instanceof TextSelection && selection.empty && !tr.getMeta('fremd') && (alt.wahl || tr.docChanged)) {
          const { $from } = selection;
          const w = wahlIn($from.parent.textBetween(0, $from.parentOffset, undefined, ATOM));
          const von = w ? $from.pos - w.laenge : 0;
          if (w && (tr.docChanged || alt.wahl?.von === von)) wahl = { ...w, von };
        }
        let { abgelehnt } = s;
        if (m.wahlZu) abgelehnt = alt.wahl?.von ?? null;
        else if (!wahl || wahl.von !== abgelehnt) abgelehnt = null;
        if (wahl && wahl.von === abgelehnt) wahl = null;
        return wahl === s.wahl && abgelehnt === s.abgelehnt ? s : { ...s, wahl, abgelehnt };
      },
    },
    appendTransaction(trs, _, state) {
      const { zu } = nebenKey.getState(state)!;
      let tr: Transaction | null = null;
      // Wohin der Cursor kommt, das ist offen.
      if (zu.size > 0) {
        const { from } = state.selection;
        const v = verborgen(state.doc, zu).find((x) => from >= x.von && from < x.bis);
        if (v) tr = merke(state.tr, { klappe: v.kopf });
      }
      // Unter einer Tabelle oder Linie lässt sich immer weiterschreiben.
      const letzte = state.doc.lastChild;
      if (trs.some((t) => t.docChanged && !t.getMeta('fremd')) && letzte && !letzte.isTextblock) tr = (tr ?? state.tr).insert(state.doc.content.size, N.absatz.create());
      return tr;
    },
    props: { decorations: (state) => nebenKey.getState(state)?.decos },
  });
