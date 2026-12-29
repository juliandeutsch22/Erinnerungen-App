// ansichten.web.ts — wie Punkte, Überschriften, Tabellen und Verweise im Text
// stehen. Was man antippt statt beschreibt, ist für den Cursor nicht da.
import type { Node } from 'prosemirror-model';
import { TextSelection } from 'prosemirror-state';
import type { Decoration, EditorView, NodeView, ViewMutationRecord } from 'prosemirror-view';

import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { aufgabeVon, type VerweisArt, zielVon } from '@/lib/notizForm';

import { ausInhalt, schema } from './schema.web';
import type { Aufgeloest } from './feldTyp';
import { merke } from './zustand.web';

const el = (tag: string, klasse: string): HTMLElement => {
  const e = document.createElement(tag);
  e.className = klasse;
  return e;
};
/** Antippen, ohne dass der Cursor hineinspringt oder die Tastatur aufgeht. */
function knopf(e: HTMLElement, tun: () => void): void {
  e.contentEditable = 'false';
  e.addEventListener('mousedown', (x) => x.preventDefault());
  e.addEventListener('click', (x) => {
    x.preventDefault();
    x.stopPropagation();
    tun();
  });
}
const svg = (pfade: string, groesse: number) =>
  `<svg width="${groesse}" height="${groesse}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${pfade}</svg>`;

const HAKEN = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5 9 17.5 20 6.5" pathLength="1"/></svg>';

export class PunktSicht implements NodeView {
  dom = el('div', 'nf-punkt');
  contentDOM = el('div', 'nf-inhalt');
  private marke = el('span', 'nf-marke');

  constructor(private node: Node, view: EditorView, getPos: () => number | undefined, onAufgabe: (id: string) => boolean) {
    knopf(this.marke, () => {
      const pos = getPos();
      if (pos === undefined || this.node.attrs.form !== 'check') return;
      if (this.node.attrs.done) hapticSelect();
      else hapticSuccess();
      const aufgabe = aufgabeVon(ausInhalt(this.node));
      if (aufgabe && onAufgabe(aufgabe)) return;
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, done: !this.node.attrs.done, nackt: false }));
    });
    this.dom.append(this.marke, this.contentDOM);
    this.zeige();
  }
  private zeige() {
    const { form, done } = this.node.attrs;
    this.dom.dataset.form = form;
    this.dom.toggleAttribute('data-done', done);
    if (form === 'check') {
      if (!this.marke.firstChild) this.marke.innerHTML = `<span class="nf-kasten">${HAKEN}</span>`;
      this.marke.setAttribute('role', 'checkbox');
      this.marke.setAttribute('aria-checked', String(done));
      this.marke.setAttribute('aria-label', this.node.textContent || 'Punkt');
    } else {
      this.marke.replaceChildren();
      for (const a of ['role', 'aria-checked', 'aria-label']) this.marke.removeAttribute(a);
    }
  }
  update(node: Node) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.zeige();
    return true;
  }
  stopEvent = (e: Event) => this.marke.contains(e.target as globalThis.Node);
  ignoreMutation = (m: ViewMutationRecord) => m.type !== 'selection' && !this.contentDOM.contains(m.target);
}

export class KopfSicht implements NodeView {
  dom = el('div', 'nf-kopf');
  contentDOM: HTMLElement;
  private klappe = el('button', 'nf-klappe') as HTMLButtonElement;

  constructor(private node: Node, view: EditorView, getPos: () => number | undefined, decos: readonly Decoration[]) {
    this.contentDOM = el(node.attrs.stufe === 1 ? 'h2' : 'h3', '');
    this.klappe.type = 'button';
    this.klappe.tabIndex = -1;
    this.klappe.innerHTML = svg('<path d="m6 9 6 6 6-6"/>', 18);
    knopf(this.klappe, () => {
      const pos = getPos();
      if (pos === undefined) return;
      hapticSelect();
      const tr = merke(view.state.tr, { klappe: pos });
      // Stünde der Cursor darin, ginge der Abschnitt gleich wieder auf.
      if (this.klappe.getAttribute('aria-expanded') === 'true') tr.setSelection(TextSelection.create(tr.doc, pos + 1 + this.node.content.size));
      view.dispatch(tr);
    });
    this.dom.append(this.contentDOM, this.klappe);
    this.zeige(decos);
  }
  private zeige(decos: readonly Decoration[]) {
    const klassen = decos.map((d) => (d as unknown as { type: { attrs?: { class?: string } } }).type.attrs?.class ?? '').join(' ');
    this.klappe.hidden = klassen.includes('nf-titel');
    const offen = !klassen.includes('nf-zu');
    this.klappe.setAttribute('aria-expanded', String(offen));
    this.klappe.setAttribute('aria-label', `Abschnitt „${this.node.textContent}“ ${offen ? 'zuklappen' : 'aufklappen'}`);
  }
  update(node: Node, decos: readonly Decoration[]) {
    if (node.type !== this.node.type || node.attrs.stufe !== this.node.attrs.stufe) return false;
    this.node = node;
    this.zeige(decos);
    return true;
  }
  stopEvent = (e: Event) => this.klappe.contains(e.target as globalThis.Node);
  ignoreMutation = (m: ViewMutationRecord) => m.type !== 'selection' && !this.contentDOM.contains(m.target);
}

export class TabellenSicht implements NodeView {
  dom = el('div', 'nf-tabelle');
  contentDOM = document.createElement('tbody');
  constructor(private node: Node) {
    const t = document.createElement('table');
    t.append(this.contentDOM);
    this.dom.append(t);
  }
  update(node: Node) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    return true;
  }
  ignoreMutation = (m: ViewMutationRecord) => m.type !== 'selection' && !this.contentDOM.contains(m.target);
}

const ZEICHEN: Record<VerweisArt, string> = {
  notiz: '<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h5"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
  aufgabe: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  liste: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  termin: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
};

export class VerweisSicht implements NodeView {
  dom = el('span', 'nf-verweis');
  private name = document.createElement('span');
  constructor(private node: Node, private loese: (ziel: string, titel: string) => Aufgeloest, private alle: Set<VerweisSicht>, onZiel: (ziel: string) => void) {
    this.dom.setAttribute('role', 'link');
    this.dom.innerHTML = svg(ZEICHEN[zielVon(node.attrs.ziel)?.art ?? 'notiz'], 14);
    this.dom.append(this.name);
    knopf(this.dom, () => onZiel(this.node.attrs.ziel));
    alle.add(this);
    this.auffrischen();
  }
  auffrischen() {
    const { titel, fehlt } = this.loese(this.node.attrs.ziel, this.node.attrs.titel);
    if (this.name.textContent !== titel) this.name.textContent = titel;
    this.dom.toggleAttribute('data-fehlt', !!fehlt);
  }
  update(node: Node) {
    if (node.type !== this.node.type || node.attrs.ziel !== this.node.attrs.ziel) return false;
    this.node = node;
    this.auffrischen();
    return true;
  }
  selectNode() {
    this.dom.classList.add('nf-gewaehlt');
  }
  deselectNode() {
    this.dom.classList.remove('nf-gewaehlt');
  }
  destroy() {
    this.alle.delete(this);
  }
  stopEvent = (e: Event) => /^(mouse|click|touch|pointer)/.test(e.type);
  ignoreMutation = () => true;
}

export const verweisTyp = schema.nodes.verweis;
