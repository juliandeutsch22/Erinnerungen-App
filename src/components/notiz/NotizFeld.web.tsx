// NotizFeld.web.tsx — die Schreibfläche einer Notiz im Browser: ein Text, in dem
// Überschriften, Listen, Checklisten, Tabellen und Verknüpfungen dort stehen, wo
// man sie schreibt. ProseMirror hält Text und Bild zusammen; gespeichert wird
// weiter schlichter Text (lib/notizForm.ts).
import { baseKeymap, chainCommands, deleteSelection } from 'prosemirror-commands';
import { closeHistory, history, redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import { inputRules, undoInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import { Fragment, type Node, Slice } from 'prosemirror-model';
import { type Command, EditorState, Selection, TextSelection } from 'prosemirror-state';
import { addColumnAfter, addRowAfter, deleteColumn, deleteRow, deleteTable, goToNextCell, isInTable, tableEditing } from 'prosemirror-tables';
import { EditorView } from 'prosemirror-view';
import React, { useImperativeHandle, useLayoutEffect, useRef } from 'react';

import { aufgabeVon, ausMarkdown, klartext, nurText, schreibe, zeilen } from '@/lib/notizForm';
import { ausHtml, traegtForm } from '@/lib/notizHtml';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';

import { KopfSicht, PunktSicht, TabellenSicht, VerweisSicht } from './ansichten.web';
import { alleOffen, alsArt, enter, erledigteNachUnten, erledigteWeg, linieEin, regeln, rueckschritt, ruecke, stil, tabelleEin, zeilenDerWahl } from './befehle.web';
import type { Befehl, FeldStand, NotizFeldProps, Zeilenform } from './feldTyp';
import { ausFragment, ausInhalt, dokument, inhalt, knoten, schema, STILE } from './schema.web';
import { stilEinsetzen } from './stil.web';
import { kopfSchluessel, merke, neben, nebenKey, verborgen } from './zustand.web';

const N = schema.nodes;
const M = schema.marks;
export const KANN_KLAPPEN = true;

const BEFEHLE: Record<Exclude<Befehl, 'verknuepfen' | 'alleZu' | 'alleAuf'>, Command> = {
  fett: stil('fett'),
  kursiv: stil('kursiv'),
  unter: stil('unter'),
  durch: stil('durch'),
  marker: stil('marker'),
  absatz: alsArt('absatz'),
  titel1: alsArt('ueberschrift', { stufe: 1 }),
  titel2: alsArt('ueberschrift', { stufe: 2 }),
  zitat: alsArt('zitat'),
  check: alsArt('punkt', { form: 'check' }),
  strich: alsArt('punkt', { form: 'strich' }),
  nummer: alsArt('punkt', { form: 'nummer' }),
  linie: linieEin,
  tabelle: tabelleEin,
  einruecken: ruecke(1),
  ausruecken: ruecke(-1),
  zurueck: undo,
  vor: redo,
  zeileDazu: addRowAfter,
  spalteDazu: addColumnAfter,
  zeileWeg: deleteRow,
  spalteWeg: deleteColumn,
  tabelleWeg: deleteTable,
  erledigteNachUnten,
  erledigteWeg,
  alleOffen,
};
/** Danach schreibt niemand weiter: die Tastatur bleibt zu, wenn sie es war. */
const OHNE_FOKUS: Befehl[] = ['zurueck', 'vor', 'erledigteNachUnten', 'erledigteWeg', 'alleOffen', 'alleZu', 'alleAuf'];

function standVon(view: EditorView, fokus: boolean): FeldStand {
  const { state } = view;
  const { $from, empty, from, to } = state.selection;
  const n = $from.parent;
  let form: Zeilenform = 'absatz';
  if (isInTable(state)) form = 'tabelle';
  else if (n.type === N.ueberschrift) form = n.attrs.stufe === 1 ? 'titel1' : 'titel2';
  else if (n.type === N.zitat) form = 'zitat';
  else if (n.type === N.punkt) form = n.attrs.form;
  let erledigte = 0;
  let ueberschriften = 0;
  state.doc.forEach((k, _, i) => {
    if (k.type === N.punkt && k.attrs.form === 'check' && k.attrs.done) erledigte += 1;
    if (k.type === N.ueberschrift && i > 0) ueberschriften += 1;
  });
  return {
    fokus,
    form,
    stile: STILE.filter((s) => (empty ? !!M[s].isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from, to, M[s]))),
    zurueck: undoDepth(state) > 0,
    vor: redoDepth(state) > 0,
    punkt: form === 'check' && !n.attrs.done && n.textContent.trim().length > 0 && aufgabeVon(ausInhalt(n)) === null,
    erledigte,
    ueberschriften,
  };
}

/** Rollt eine Stelle ins obere Drittel. */
function rolleZu(view: EditorView, pos: number): void {
  const { node, offset } = view.domAtPos(pos);
  const el = (node.childNodes[offset] ?? node) as HTMLElement;
  const ziel = el.nodeType === 1 ? el : el.parentElement;
  let r = view.dom.parentElement;
  while (r && !/auto|scroll/.test(getComputedStyle(r).overflowY)) r = r.parentElement;
  if (r && ziel) r.scrollTop += ziel.getBoundingClientRect().top - r.getBoundingClientRect().top - r.clientHeight / 4;
}

/** Wie `scroll-padding` in public/index.html: dort hält Safari sich selbst daran. */
const LUFT = { top: 32, right: 0, bottom: 40, left: 0 };
const MAC = /Mac|iP(hone|ad|od)/.test(typeof navigator === 'undefined' ? '' : navigator.platform);

export function NotizFeld(props: NotizFeldProps) {
  const { ref, loese } = props;
  const colors = useColors();
  const reduced = useReducedMotion();
  const halter = useRef<HTMLDivElement>(null);
  const sicht = useRef<EditorView | null>(null);
  const verweise = useRef(new Set<VerweisSicht>());
  const p = useRef(props);
  useLayoutEffect(() => {
    p.current = props;
  });
  // Titel der Verweise folgen dem, was sie meinen.
  useLayoutEffect(() => {
    for (const v of verweise.current) v.auffrischen();
  }, [loese]);

  const titelVon = (ziel: string, titel: string) => p.current.loese(ziel, titel).titel;

  useLayoutEffect(() => {
    stilEinsetzen();
    let stand = '';
    let wahl = '';
    let zu = p.current.zu.join('\n');
    let fokus = false;
    const melde = (view: EditorView) => {
      const s = standVon(view, fokus);
      const t = JSON.stringify(s);
      if (t !== stand) {
        stand = t;
        p.current.onStand(s);
      }
      const w = nebenKey.getState(view.state)!.wahl;
      const wt = JSON.stringify(w);
      if (wt !== wahl) {
        wahl = wt;
        p.current.onWahl(w);
      }
    };

    const state = EditorState.create({
      doc: dokument(zeilen(p.current.anfang)),
      plugins: [
        inputRules({ rules: regeln }),
        // Solange eine Auswahl offen ist, gehören ihr diese Tasten.
        keymap(
          Object.fromEntries(
            (['ArrowUp', 'ArrowDown', 'Enter', 'Escape'] as const).map((k) => [
              k,
              (s: EditorState, _d: unknown, v?: EditorView) => {
                if (!nebenKey.getState(s)?.wahl || !p.current.wahlTaste(k)) return false;
                if (k === 'Escape' && v) v.dispatch(merke(v.state.tr, { wahlZu: true }));
                return true;
              },
            ]),
          ),
        ),
        keymap({
          Enter: enter,
          Backspace: chainCommands(undoInputRule, deleteSelection, rueckschritt),
          Tab: chainCommands(goToNextCell(1), (s, d, v) => {
            // In der letzten Zelle entsteht eine neue Zeile.
            if (!isInTable(s)) return false;
            addRowAfter(s, d);
            return v ? goToNextCell(1)(v.state, v.dispatch) : true;
          }, ruecke(1)),
          'Shift-Tab': chainCommands(goToNextCell(-1), ruecke(-1)),
          'Mod-b': stil('fett'),
          'Mod-i': stil('kursiv'),
          'Mod-u': stil('unter'),
          'Mod-Shift-x': stil('durch'),
          'Mod-Shift-h': BEFEHLE.titel1,
          'Mod-Shift-j': BEFEHLE.titel2,
          'Mod-Shift-l': BEFEHLE.check,
          'Mod-Shift-7': BEFEHLE.strich,
          'Mod-Shift-9': BEFEHLE.nummer,
          'Mod-Shift-u': (s, d) => {
            const alle = zeilenDerWahl(s).filter((x) => x.node.type === N.punkt && x.node.attrs.form === 'check');
            if (alle.length === 0) return false;
            const done = alle.some((x) => !x.node.attrs.done);
            const tr = s.tr;
            for (const { node, pos } of alle) tr.setNodeMarkup(pos, undefined, { ...node.attrs, done });
            d?.(tr);
            return true;
          },
          'Mod-z': undo,
          'Shift-Mod-z': redo,
          ...(MAC ? {} : { 'Mod-y': redo }),
        }),
        keymap(baseKeymap),
        history(),
        neben((doc) => {
          const gemerkt = new Set(p.current.zu);
          return new Set([...kopfSchluessel(doc)].filter(([, k]) => gemerkt.has(k)).map(([pos]) => pos));
        }),
        tableEditing(),
      ],
    });

    const view = new EditorView(halter.current!, {
      state,
      // Die Schreibstelle klebt nie am Rand: eine Zeile bleibt davor und dahinter frei.
      scrollMargin: LUFT,
      scrollThreshold: LUFT,
      attributes: { class: 'nf', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Notiztext', autocapitalize: 'sentences', spellcheck: 'true' },
      nodeViews: {
        punkt: (n, v, pos) => new PunktSicht(n, v, pos, (id) => p.current.onAufgabe(id)),
        ueberschrift: (n, v, pos, decos) => new KopfSicht(n, v, pos, decos),
        table: (n) => new TabellenSicht(n),
        verweis: (n) => new VerweisSicht(n, (z, t) => p.current.loese(z, t), verweise.current, (z) => p.current.onZiel(z)),
      },
      dispatchTransaction(tr) {
        const { state: neu, transactions } = view.state.applyTransaction(tr);
        const alt = view.state;
        view.updateState(neu);
        if (transactions.some((t) => t.docChanged && !t.getMeta('fremd') && !t.getMeta('still')) && !neu.doc.eq(alt.doc)) p.current.onAendern(schreibe(ausFragment(neu.doc.content, titelVon)));
        const k = kopfSchluessel(neu.doc);
        const jetzt = [...nebenKey.getState(neu)!.zu].flatMap((pos) => k.get(pos) ?? []);
        if (jetzt.join('\n') !== zu) {
          zu = jetzt.join('\n');
          p.current.onZu(jetzt);
        }
        melde(view);
      },
      clipboardTextSerializer: (s) => klartext(schreibe(ausFragment(s.content, titelVon))),
      handlePaste(v, e) {
        const d = e.clipboardData;
        if (!d) return false;
        const html = d.getData('text/html');
        const text = d.getData('text/plain');
        const dateien = [...d.files];
        if (dateien.length > 0 && !text.trim()) {
          p.current.onDateien(dateien);
          return true;
        }
        const s = v.state;
        if (/^(https?:\/\/|mailto:)\S+$/.test(text.trim()) && !s.selection.empty && s.selection.$from.sameParent(s.selection.$to)) {
          v.dispatch(s.tr.addMark(s.selection.from, s.selection.to, M.link.create({ href: text.trim() })));
          return true;
        }
        if (html.includes('data-pm-slice') && !isInTable(s)) return false;
        let alle = html && traegtForm(html) ? ausHtml(html) : [];
        if (alle.length === 0) alle = zeilen(ausMarkdown(text));
        if (alle.length === 0 || (!text && alle.every((z) => z.art === 'absatz' && z.stuecke.length === 0))) return false;
        const tr = closeHistory(s.tr);
        if (isInTable(s)) {
          // Eine Zelle fasst eine Zeile.
          const eine = alle.flatMap((z, i) => (z.art === 'linie' ? [] : [...(i > 0 ? [{ text: ' ' }] : []), ...(z.art === 'tabelle' ? [{ text: z.reihen.flat().map(nurText).join(' ') }] : z.stuecke)]));
          tr.replaceSelection(new Slice(inhalt(eine), 0, 0));
        } else if (alle.length === 1 && alle[0].art === 'absatz') {
          tr.replaceSelection(new Slice(inhalt(alle[0].stuecke), 0, 0));
        } else {
          if (!s.selection.empty) tr.deleteSelection();
          const { $from } = tr.selection;
          const bloecke = alle.map(knoten);
          if ($from.parent.type === N.absatz && $from.parent.content.size === 0) {
            const ab = $from.before();
            tr.replaceWith(ab, ab + 2, bloecke);
            tr.setSelection(Selection.near(tr.doc.resolve(ab + bloecke.reduce((g, b) => g + b.nodeSize, 0)), -1));
          } else {
            tr.replaceSelection(new Slice(Fragment.from(bloecke), alle[0].art === 'absatz' ? 1 : 0, alle[alle.length - 1].art === 'absatz' ? 1 : 0));
          }
        }
        v.dispatch(tr.setMeta('paste', true).scrollIntoView());
        return true;
      },
      handleDrop(_v, e) {
        const dateien = [...((e as DragEvent).dataTransfer?.files ?? [])];
        if (dateien.length === 0) return false;
        e.preventDefault();
        p.current.onDateien(dateien);
        return true;
      },
      handleDOMEvents: {
        focus: (v) => {
          fokus = true;
          // Unter einer Tabelle am Ende braucht es Platz zum Weiterschreiben.
          if (!v.state.doc.lastChild?.isTextblock) v.dispatch(v.state.tr.insert(v.state.doc.content.size, N.absatz.create()).setMeta('still', true).setMeta('addToHistory', false));
          melde(v);
          return false;
        },
        blur: (v) => {
          fokus = false;
          melde(v);
          return false;
        },
        mousedown: (_, e) => {
          if ((e.target as Element).closest?.('.nf-tag,.nf-link,.nf a')) {
            e.preventDefault();
            return true;
          }
          return false;
        },
        click: (_, e) => {
          const ziel = e.target as Element;
          const tag = ziel.closest<HTMLElement>('.nf-tag');
          const link = ziel.closest<HTMLElement>('.nf-link, .nf a');
          if (!tag && !link) return false;
          e.preventDefault();
          if (tag) p.current.onTag(tag.dataset.tag!);
          else window.open(link!.dataset.href ?? link!.getAttribute('href')!, '_blank', 'noopener');
          return true;
        },
      },
    });
    sicht.current = view;
    melde(view);
    if (p.current.autoFocus) view.focus();
    return () => {
      sicht.current = null;
      view.destroy();
    };
  }, []);

  useImperativeHandle(ref, () => {
    const zuPosition = (pos: number) => {
      const v = sicht.current!;
      // Liegt es in einem zugeklappten Abschnitt, geht der auf.
      const n = nebenKey.getState(v.state)!;
      const kopf = verborgen(v.state.doc, n.zu).find((x) => pos >= x.von && pos < x.bis)?.kopf;
      if (kopf !== undefined) v.dispatch(merke(v.state.tr, { klappe: kopf }));
      rolleZu(v, pos);
    };
    return {
      befehl(b) {
        const v = sicht.current;
        if (!v) return;
        if (!OHNE_FOKUS.includes(b)) v.focus();
        if (b === 'verknuepfen') {
          const { $from } = v.state.selection;
          const vor = $from.parent.textBetween(0, $from.parentOffset, undefined, ' ');
          v.dispatch(v.state.tr.insertText(/(^|\s)$/.test(vor) ? '@' : ' @').scrollIntoView());
        } else if (b === 'alleZu' || b === 'alleAuf') {
          const tr = merke(v.state.tr, { klappen: b === 'alleZu' ? [...kopfSchluessel(v.state.doc).keys()] : [] });
          v.dispatch(b === 'alleZu' ? tr.setSelection(Selection.atStart(tr.doc)) : tr);
        } else BEFEHLE[b](v.state, v.dispatch, v);
      },
      setze(body) {
        const v = sicht.current;
        if (!v) return;
        const neu = dokument(zeilen(body));
        const alt = v.state.doc;
        const ab = alt.content.findDiffStart(neu.content);
        if (ab === null) return;
        const ende = alt.content.findDiffEnd(neu.content)!;
        const ueber = Math.max(0, ab - Math.min(ende.a, ende.b));
        let tr = v.state.tr;
        try {
          tr.replace(ab, ende.a + ueber, neu.slice(ab, ende.b + ueber));
          if (!tr.doc.eq(neu)) throw new Error('anders');
        } catch {
          tr = v.state.tr.replaceWith(0, alt.content.size, neu.content);
        }
        v.dispatch(tr.setMeta('fremd', true).setMeta('addToHistory', false));
      },
      fokus: () => sicht.current?.focus(),
      blur: () => sicht.current?.dom.blur(),
      waehle(was) {
        const v = sicht.current;
        const w = v && nebenKey.getState(v.state)?.wahl;
        if (!v || !w) return;
        const neu = 'tag' in was ? [schema.text(`#${was.tag} `)] : [N.verweis.create({ ziel: was.ziel, titel: was.titel }), schema.text(' ')];
        const bis = v.state.selection.from;
        v.dispatch(closeHistory(v.state.tr).replaceWith(w.von, bis, neu).scrollIntoView());
        v.focus();
      },
      wahlZu() {
        const v = sicht.current;
        if (v) v.dispatch(merke(v.state.tr, { wahlZu: true }));
      },
      punkt() {
        const n = sicht.current?.state.selection.$from.parent;
        return n?.type === N.punkt ? nurText(ausInhalt(n, titelVon)).trim() : null;
      },
      punktWird(text, ziel, titel) {
        const v = sicht.current;
        if (!v) return false;
        const { from } = v.state.selection;
        let stelle: { pos: number; n: Node } | null = null;
        v.state.doc.forEach((n, pos) => {
          if (n.type !== N.punkt || nurText(ausInhalt(n, titelVon)).trim() !== text) return;
          if (!stelle || (from > pos && from < pos + n.nodeSize)) stelle = { pos, n };
        });
        const s = stelle as { pos: number; n: Node } | null;
        if (!s) return false;
        const tr = closeHistory(v.state.tr).replaceWith(s.pos + 1, s.pos + 1 + s.n.content.size, N.verweis.create({ ziel, titel }));
        v.dispatch(tr.setNodeMarkup(s.pos, undefined, { ...s.n.attrs, form: 'check', done: false, nackt: false }));
        return true;
      },
      suche(q) {
        const v = sicht.current;
        if (!v) return 0;
        v.dispatch(merke(v.state.tr, { suche: q }));
        return nebenKey.getState(v.state)!.treffer.length;
      },
      zeige(n) {
        const v = sicht.current;
        const t = v && nebenKey.getState(v.state)!.treffer[n];
        if (!v || !t) return;
        v.dispatch(merke(v.state.tr, { zeige: n }));
        zuPosition(t.von);
      },
      zuAbschnitt(name) {
        const v = sicht.current;
        if (!v) return;
        let ziel: { pos: number; n: Node } | null = null;
        v.state.doc.forEach((n, pos) => {
          if (!ziel && n.type === N.ueberschrift && nurText(ausInhalt(n, titelVon)).trim() === name) ziel = { pos, n };
        });
        const z = ziel as { pos: number; n: Node } | null;
        if (!z) return;
        zuPosition(z.pos + 1);
        v.dispatch(v.state.tr.setSelection(TextSelection.create(v.state.doc, z.pos + 1 + z.n.content.size)));
      },
    };
  }, []);

  return (
    <div
      ref={halter}
      style={
        {
          '--text': colors.text,
          '--text2': colors.text2,
          '--text3': colors.text3,
          '--teal': colors.teal,
          '--fill': colors.fill,
          '--auf': colors.auf,
          '--blatt': colors.bg2,
          '--rand': colors.border3,
          '--linie2': colors.border2,
          '--auswahl': colors.auswahl,
          '--kontur': colors.auswahlKontur,
          '--dauer': reduced ? '0ms' : '160ms',
        } as React.CSSProperties
      }
    />
  );
}
