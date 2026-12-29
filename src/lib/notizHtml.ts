// notizHtml.ts — Formatiertes aus anderen Programmen (Webseiten, Apple Notizen,
// Word, Google Docs) als Zeilen einer Notiz. Läuft nur im Browser.
import type { Punktart, Stil, Stueck, Zeile } from '@/lib/notizForm';

const BLOCK = /^(P|DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|ASIDE|FIGURE|FIGCAPTION|ADDRESS|DL|DT|DD|FORM|FIELDSET|DETAILS|SUMMARY|BODY|CENTER)$/;
const WEG = /^(SCRIPT|STYLE|META|LINK|TITLE|HEAD|NOSCRIPT|TEMPLATE|SVG|BUTTON|IFRAME)$/i;

function stilVon(el: HTMLElement, da: Stil[]): Stil[] {
  const s = new Set(da);
  const css = el.style;
  const g = css.fontWeight;
  if (/^(B|STRONG|TH)$/.test(el.tagName)) s.add('fett');
  // Google Docs legt um alles ein <b> mit normaler Stärke.
  if (g === 'bold' || g === 'bolder' || Number(g) >= 600) s.add('fett');
  else if (g) s.delete('fett');
  if (/^(I|EM|CITE)$/.test(el.tagName) || css.fontStyle === 'italic') s.add('kursiv');
  const linie = `${css.textDecoration} ${css.textDecorationLine}`;
  if (/^(U|INS)$/.test(el.tagName) || linie.includes('underline')) s.add('unter');
  if (/^(S|STRIKE|DEL)$/.test(el.tagName) || linie.includes('line-through')) s.add('durch');
  if (el.tagName === 'MARK') s.add('marker');
  return [...s];
}

export function ausHtml(html: string): Zeile[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: Zeile[] = [];
  let offen: Stueck[] = [];
  // Womit die laufende Zeile beginnt.
  let als: (s: Stueck[]) => Zeile = (stuecke) => ({ art: 'absatz', stuecke });
  let leer = 0;

  const schliessen = () => {
    const text = offen.map((x) => ('text' in x ? x.text : 'x')).join('');
    if (text.trim()) {
      const erste = offen[0];
      const letzte = offen[offen.length - 1];
      if ('text' in erste) offen[0] = { ...erste, text: erste.text.replace(/^\s+/, '') };
      if ('text' in letzte) offen[offen.length - 1] = { ...offen[offen.length - 1], text: (offen[offen.length - 1] as { text: string }).text.replace(/\s+$/, '') };
      out.push(als(offen));
      leer = 0;
    }
    offen = [];
  };
  const leerzeile = () => {
    if (out.length > 0 && leer === 0) out.push({ art: 'absatz', stuecke: [] });
    leer += 1;
  };

  const inZeile = (tun: () => void, form: typeof als) => {
    schliessen();
    const vorher = als;
    als = form;
    tun();
    schliessen();
    als = vorher;
  };

  const kinder = (n: Node, stile: Stil[], link?: string, pre?: boolean) => n.childNodes.forEach((k) => geh(k, stile, link, pre));

  function geh(n: Node, stile: Stil[], link?: string, pre?: boolean): void {
    if (n.nodeType === 3) {
      const roh = n.textContent ?? '';
      const teile = pre ? roh.split('\n') : [roh.replace(/[\s\u00a0]+/g, ' ')];
      teile.forEach((t, i) => {
        if (i > 0) schliessen();
        const vor = offen[offen.length - 1];
        const text = !pre && (!vor || ('text' in vor && vor.text.endsWith(' '))) ? t.replace(/^ /, '') : t;
        if (text) offen.push({ text, ...(stile.length ? { stile } : {}), ...(link ? { link } : {}) });
      });
      return;
    }
    if (!(n instanceof HTMLElement) || WEG.test(n.tagName) || n.style.display === 'none') return;
    const t = n.tagName;
    const s = stilVon(n, stile);
    if (t === 'BR') {
      if (offen.length === 0) leerzeile();
      else schliessen();
      return;
    }
    if (t === 'HR') {
      schliessen();
      out.push({ art: 'linie' });
      return;
    }
    if (/^H[1-6]$/.test(t)) {
      const stufe = Number(t[1]) <= 2 ? 1 : 2;
      inZeile(() => kinder(n, s.filter((x) => x !== 'fett'), link), (stuecke) => ({ art: 'ueberschrift', stufe, stuecke }));
      return;
    }
    if (t === 'BLOCKQUOTE') {
      inZeile(() => kinder(n, s, link), (stuecke) => ({ art: 'zitat', stuecke }));
      return;
    }
    if (t === 'UL' || t === 'OL' || t === 'MENU') {
      schliessen();
      kinder(n, s, link);
      return;
    }
    if (t === 'LI') {
      let tiefe = -1;
      for (let e: HTMLElement | null = n; e; e = e.parentElement) if (/^(UL|OL|MENU)$/.test(e.tagName)) tiefe += 1;
      const box = n.querySelector<HTMLInputElement>('input[type=checkbox]');
      const eigene = box && box.closest('li') === n ? box : null;
      const aria = n.getAttribute('aria-checked') ?? (n.getAttribute('role') === 'checkbox' ? 'false' : null);
      const form: Punktart = eigene || aria !== null ? 'check' : n.parentElement?.tagName === 'OL' ? 'nummer' : 'strich';
      const done = eigene ? eigene.checked || eigene.hasAttribute('checked') : aria === 'true';
      let erste = true;
      inZeile(() => kinder(n, s, link), (stuecke) => {
        if (!erste) return { art: 'absatz', stuecke };
        erste = false;
        return { art: 'punkt', form, einzug: '  '.repeat(Math.max(0, tiefe)), done, stuecke };
      });
      return;
    }
    if (t === 'TABLE') {
      schliessen();
      const reihen = [...(n as HTMLTableElement).rows].map((r) =>
        [...r.cells].map((z) => {
          const innen = ausHtml(z.innerHTML);
          return innen.flatMap((x, i): Stueck[] => (x.art === 'linie' || x.art === 'tabelle' ? [] : [...(i > 0 && x.stuecke.length ? [{ text: ' ' }] : []), ...x.stuecke]));
        }),
      ).filter((r) => r.length > 0);
      const breite = Math.max(0, ...reihen.map((r) => r.length));
      if (breite > 1) out.push({ art: 'tabelle', reihen: reihen.map((r) => Array.from({ length: breite }, (_, i) => r[i] ?? [])) });
      // Eine Spalte ist keine Tabelle, sondern Seitenaufbau (Mails, alte Webseiten).
      else kinder(n, s, link);
      return;
    }
    if (t === 'A') {
      const ziel = n.getAttribute('href') ?? '';
      kinder(n, s, /^(https?:\/\/|mailto:|tel:)[^\s]+$/.test(ziel) ? ziel : link);
      return;
    }
    if (t === 'PRE') {
      schliessen();
      kinder(n, s, link, true);
      schliessen();
      return;
    }
    if (BLOCK.test(t) || /^(TBODY|TR|TD|TH)$/.test(t)) {
      schliessen();
      kinder(n, s, link, pre || /^(pre|pre-wrap|break-spaces)$/.test(n.style.whiteSpace));
      schliessen();
      return;
    }
    kinder(n, s, link, pre);
  }
  kinder(doc.body, []);
  schliessen();
  while (out.length > 1 && out[out.length - 1].art === 'absatz' && (out[out.length - 1] as { stuecke: Stueck[] }).stuecke.length === 0) out.pop();
  return out;
}

/** Trägt das HTML Form, oder ist es nur verpackter Text? */
export const traegtForm = (html: string): boolean => /<(h[1-6]|li|table|b|strong|i|em|u|s|strike|del|mark|blockquote|hr|a)[\s>]|font-weight:\s*(bold|[6-9]00)|font-style:\s*italic/i.test(html);
