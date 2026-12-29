// notizForm.ts — wie eine Notiz geschrieben steht. `body` bleibt schlichter Text,
// damit Suche, Abgleich, Backup und Assistent ihn lesen können; Form steht als
// Markdown darin. EINE Zeile ist ein Baustein, nur eine Tabelle braucht mehrere.
//
//   # Überschrift   ## Unterüberschrift   > Zitat   ---   | a | b |
//   - [ ] offen     - [x] erledigt        * Aufzählung    1. Nummer
//   **fett**  *kursiv*  __unterstrichen__  ~~gestrichen~~  ==markiert==
//   [Titel](stoa:notiz/ID#Abschnitt)  [Text](https://…)  #tag
//
// Nacktes „- Text“ bleibt ein offener Punkt, so liest es Stoa seit jeher.
// Zwei Regeln halten alte Notizen heil: Was `zeilen` liest, schreibt `schreibe`
// wieder genauso; und eine Nummer gilt nur in der Reihe ab 1, denn „24. Dezember“
// ist keine Liste.
import { normalizeTag } from '@/data/types';

export type Stil = 'fett' | 'kursiv' | 'unter' | 'durch' | 'marker';
export type Stueck = { text: string; stile?: Stil[]; link?: string } | { verweis: string; titel: string };
export type Punktart = 'check' | 'strich' | 'nummer';
export type Zeile =
  | { art: 'absatz'; stuecke: Stueck[] }
  | { art: 'ueberschrift'; stufe: 1 | 2; stuecke: Stueck[] }
  | { art: 'punkt'; form: Punktart; einzug: string; done: boolean; nackt?: boolean; stuecke: Stueck[] }
  | { art: 'zitat'; stuecke: Stueck[] }
  | { art: 'linie' }
  | { art: 'tabelle'; reihen: Stueck[][][] };

const ZEICHEN: [Stil, string][] = [['fett', '**'], ['unter', '__'], ['durch', '~~'], ['marker', '=='], ['kursiv', '*']];
const SONDER = /\\([\\*_~=[\]#>|\-.])/g;
const WORT = /[\p{L}\p{N}]/u;

// ——— Innerhalb einer Zeile ———

function schluss(s: string, ab: number, z: string): number {
  for (let i = s.indexOf(z, ab); i !== -1; i = s.indexOf(z, i + 1)) {
    if (s[i - 1] === '\\') continue;
    if (z === '*' && s[i + 1] === '*') { i += 1; continue; }
    if (/\s/.test(s[i - 1])) continue;
    // „***a***“: das letzte Paar schließt fett.
    if (z === '**' && s[i + 2] === '*') i += 1;
    if (i >= ab && !WORT.test(s[i + z.length] ?? '')) return i;
  }
  return -1;
}

export function stuecke(s: string, stile: Stil[] = []): Stueck[] {
  const out: Stueck[] = [];
  let roh = '';
  const leeren = () => {
    if (roh) out.push({ text: roh.replace(SONDER, '$1'), ...(stile.length ? { stile } : {}) });
    roh = '';
  };
  for (let i = 0; i < s.length; ) {
    if (s[i] === '\\' && i + 1 < s.length) {
      roh += s.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (s[i] === '[') {
      const m = /^\[((?:\\.|[^\]\\])*)\]\((stoa:[^\s)]+|(?:https?:\/\/|mailto:|tel:)(?:[^\s()]|\([^\s()]*\))+)\)/.exec(s.slice(i));
      if (m) {
        leeren();
        if (m[2].startsWith('stoa:')) out.push({ verweis: m[2].slice(5), titel: m[1].replace(SONDER, '$1') });
        else out.push(...stuecke(m[1], stile).map((x) => ('text' in x ? { ...x, link: m[2] } : x)));
        i += m[0].length;
        continue;
      }
    }
    // Eine Adresse ist kein Stil, auch wenn sie Unterstriche trägt.
    const adresse = /^https?:\/\/\S+/.exec(s.slice(i));
    if (adresse) {
      roh += adresse[0];
      i += adresse[0].length;
      continue;
    }
    const moeglich = ZEICHEN.filter(([stil, z]) => s.startsWith(z, i) && !stile.includes(stil) && !WORT.test(s[i - 1] ?? '') && /\S/.test(s[i + z.length] ?? ' '));
    let paar = moeglich[0];
    let ende = paar ? schluss(s, i + paar[1].length + 1, paar[1]) : -1;
    // „***a** b*“: außen steht, was später schließt.
    if (paar?.[1] === '**' && moeglich[1] && s[i + 2] === '*') {
      const kursiv = schluss(s, i + 4, '*');
      if (kursiv > ende) [paar, ende] = [moeglich[1], kursiv];
    }
    if (paar && ende !== -1) {
      leeren();
      out.push(...stuecke(s.slice(i + paar[1].length, ende), [...stile, paar[0]]));
      i = ende + paar[1].length;
      continue;
    }
    roh += s[i];
    i += 1;
  }
  leeren();
  return out;
}

/** Nebeneinander Gleiches wird eins — sonst wären zwei gleiche Zeilen „verschieden“. */
function verdichtet(alle: Stueck[]): Stueck[] {
  const out: Stueck[] = [];
  for (const x of alle) {
    const vor = out[out.length - 1];
    if ('text' in x && x.text === '') continue;
    if (vor && 'text' in vor && 'text' in x && vor.link === x.link && String([...(vor.stile ?? [])].sort()) === String([...(x.stile ?? [])].sort())) {
      out[out.length - 1] = { ...vor, text: vor.text + x.text };
    } else out.push('text' in x ? { text: x.text, ...(x.stile?.length ? { stile: [...x.stile].sort() } : {}), ...(x.link ? { link: x.link } : {}) } : x);
  }
  return out;
}
/** Ob ein Leerzeichen fett ist, sieht niemand: es trägt in jedem Vergleich keinen Stil. */
const ohneLeerstil = (alle: Stueck[]): Stueck[] =>
  verdichtet(alle.flatMap((x): Stueck[] => ('text' in x && x.stile?.length ? (x.text.match(/\s+|\S+/g) ?? []).map((text) => (/\s/.test(text) ? { text, ...(x.link ? { link: x.link } : {}) } : { ...x, text })) : [x])));
export const gleicheStuecke = (a: Stueck[], b: Stueck[]): boolean => JSON.stringify(ohneLeerstil(a)) === JSON.stringify(ohneLeerstil(b));

const maske = (t: string) => t.replace(/[\\*_~=[\]]/g, '\\$&');

function setze(alle: Stueck[], geschuetzt: boolean): string {
  let out = '';
  let offen: Stil[] = [];
  const zu = (bis: Stil[]) => {
    while (offen.some((s) => !bis.includes(s))) {
      const weg = offen[offen.length - 1];
      out += ZEICHEN.find(([s]) => s === weg)![1];
      offen = offen.slice(0, -1);
    }
  };
  for (let i = 0; i < alle.length; i++) {
    const x = alle[i];
    if ('verweis' in x) {
      zu([]);
      out += `[${maske(x.titel)}](stoa:${x.verweis})`;
      continue;
    }
    const text = geschuetzt && !x.link ? maske(x.text) : x.text;
    if (x.link) {
      zu([]);
      const innen = setze([{ text: x.text, stile: x.stile }], geschuetzt);
      out += `[${geschuetzt ? innen : innen.replace(/[[\]]/g, '\\$&')}](${x.link})`;
      continue;
    }
    // Leerraum am Rand eines Stils gehört nach draußen, sonst gälte das Zeichen nicht.
    const [, vor, kern, nach] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text) as RegExpExecArray;
    const stile = ZEICHEN.map(([s]) => s).filter((s) => x.stile?.includes(s));
    if (!kern) {
      zu(offen.filter((s) => stile.includes(s)));
      out += text;
      continue;
    }
    zu(offen.filter((s) => stile.includes(s)));
    out += vor;
    // Was länger gilt, öffnet zuerst.
    const reicht = (s: Stil) => {
      let k = i;
      for (; k + 1 < alle.length; k++) {
        const y = alle[k + 1];
        if (!('text' in y) || y.link || !y.stile?.includes(s)) break;
      }
      return k;
    };
    for (const s of stile.filter((y) => !offen.includes(y)).sort((a, b) => reicht(b) - reicht(a))) {
      out += ZEICHEN.find(([y]) => y === s)![1];
      offen = [...offen, s];
    }
    out += kern;
    // Ein Stil reicht über das Leerzeichen, wenn es dahinter mit ihm weitergeht.
    const naechstes = alle[i + 1];
    if (nach) zu(naechstes && 'text' in naechstes && !naechstes.link && /^\S/.test(naechstes.text) ? offen.filter((s) => naechstes.stile?.includes(s)) : []);
    out += nach;
  }
  zu([]);
  return out;
}

/** Stile, die mitten im Wort beginnen oder enden, kann Markdown nicht: dann gilt
 *  der Stil für das ganze Wort. */
function aufWoerter(alle: Stueck[]): Stueck[] {
  const out = verdichtet(alle);
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1];
    const b = out[i];
    if (!('text' in a) || !('text' in b) || a.link || b.link || !WORT.test(a.text.slice(-1)) || !WORT.test(b.text[0])) continue;
    const kopf = /^[\p{L}\p{N}]+/u.exec(b.text)![0];
    const schwanz = /[\p{L}\p{N}]+$/u.exec(a.text)![0];
    if ((b.stile?.length ?? 0) > (a.stile?.length ?? 0)) {
      out[i - 1] = { ...a, text: a.text.slice(0, -schwanz.length) };
      out[i] = { ...b, text: schwanz + b.text };
    } else {
      out[i - 1] = { ...a, text: a.text + kopf };
      out[i] = { ...b, text: b.text.slice(kopf.length) };
    }
  }
  return verdichtet(out);
}

function setzeSicher(alle: Stueck[], lesen: (s: string) => Stueck[] = stuecke): string {
  for (const versuch of [alle, aufWoerter(alle)]) {
    for (const geschuetzt of [false, true]) {
      const t = setze(versuch, geschuetzt);
      if (gleicheStuecke(lesen(t), versuch)) return t;
    }
  }
  // Der Text ist wichtiger als seine Form.
  const ohneStil = alle.map((x) => ('text' in x ? { text: x.text, ...(x.link ? { link: x.link } : {}) } : x));
  const t = setze(ohneStil, false);
  return gleicheStuecke(lesen(t), ohneStil) ? t : setze(ohneStil, true);
}

// ——— Zeilen ———

const PUNKT_RE = /^(\s*)- (?:\[( |x)\](?: |$))?(.*)$/;
const STRICH_RE = /^(\s*)\* (.*)$/;
const NUMMER_RE = /^(\s*)(\d{1,4})\. (.*)$/;
const TRENNER_RE = /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*$/;
const REIHE_RE = /^\s*\|.*\|\s*$/;

/** Zählt nummerierte Zeilen je Einzug mit. */
export function zaehler() {
  let stand: { breite: number; n: number }[] = [];
  return {
    naechste(einzug: string): number {
      const vor = stand.filter((s) => s.breite <= einzug.length);
      const da = vor[vor.length - 1];
      return da && da.breite === einzug.length ? da.n + 1 : 1;
    },
    punkt(einzug: string, nummer: boolean) {
      const n = nummer ? this.naechste(einzug) : 0;
      stand = stand.filter((s) => s.breite < einzug.length);
      if (nummer) stand.push({ breite: einzug.length, n });
    },
    ende() {
      stand = [];
    },
  };
}

function zellen(zeile: string): string[] {
  const kern = zeile.trim().replace(/^\|/, '').replace(/\|$/, '');
  const out = [''];
  for (let i = 0; i < kern.length; i++) {
    if (kern[i] === '\\' && kern[i + 1] === '|') out[out.length - 1] += kern[i++] + kern[i];
    else if (kern[i] === '|') out.push('');
    else out[out.length - 1] += kern[i];
  }
  return out.map((z) => z.trim());
}

export function zeilen(body: string): Zeile[] {
  const roh = body.split('\n');
  const z = zaehler();
  const out: Zeile[] = [];
  for (let i = 0; i < roh.length; i++) {
    const s = roh[i];
    if (REIHE_RE.test(s) && TRENNER_RE.test(roh[i + 1] ?? '')) {
      const reihen = [zellen(s)];
      for (i += 2; i < roh.length && REIHE_RE.test(roh[i]); i++) reihen.push(zellen(roh[i]));
      i -= 1;
      const breite = Math.max(...reihen.map((r) => r.length));
      out.push({ art: 'tabelle', reihen: reihen.map((r) => Array.from({ length: breite }, (_, k) => stuecke(r[k] ?? ''))) });
      z.ende();
      continue;
    }
    const punkt = PUNKT_RE.exec(s);
    if (punkt) {
      const nackt = punkt[2] === undefined;
      out.push({ art: 'punkt', form: 'check', einzug: punkt[1], done: punkt[2] === 'x', ...(nackt ? { nackt } : {}), stuecke: stuecke(punkt[3]) });
      z.punkt(punkt[1], false);
      continue;
    }
    const strich = STRICH_RE.exec(s);
    if (strich) {
      out.push({ art: 'punkt', form: 'strich', einzug: strich[1], done: false, stuecke: stuecke(strich[2]) });
      z.punkt(strich[1], false);
      continue;
    }
    const nummer = NUMMER_RE.exec(s);
    if (nummer && Number(nummer[2]) === z.naechste(nummer[1])) {
      out.push({ art: 'punkt', form: 'nummer', einzug: nummer[1], done: false, stuecke: stuecke(nummer[3]) });
      z.punkt(nummer[1], true);
      continue;
    }
    z.ende();
    const kopf = /^(#{1,2}) (.*)$/.exec(s);
    if (kopf) out.push({ art: 'ueberschrift', stufe: kopf[1].length as 1 | 2, stuecke: stuecke(kopf[2]) });
    else if (s.startsWith('> ')) out.push({ art: 'zitat', stuecke: stuecke(s.slice(2)) });
    else if (s === '---') out.push({ art: 'linie' });
    else out.push({ art: 'absatz', stuecke: stuecke(s) });
  }
  return out;
}

export function schreibe(alle: Zeile[]): string {
  const z = zaehler();
  const out: string[] = [];
  for (const [i, x] of alle.entries()) {
    if (x.art === 'punkt') {
      const text = setzeSicher(x.stuecke);
      const nr = z.naechste(x.einzug);
      z.punkt(x.einzug, x.form === 'nummer');
      if (x.form === 'nummer') out.push(`${x.einzug}${nr}. ${text}`);
      else if (x.form === 'strich') out.push(`${x.einzug}* ${text}`);
      // „- [ ] …“ als Text eines nackten Punkts würde sonst zum Kästchen.
      else out.push(x.nackt && !x.done && !/^\[[ x]\](?: |$)/.test(text) ? `${x.einzug}- ${text}` : `${x.einzug}- [${x.done ? 'x' : ' '}] ${text}`);
      continue;
    }
    if (x.art === 'absatz') {
      const s = setzeSicher(x.stuecke);
      // Ein Absatz, der nur aussieht wie eine Überschrift oder Liste, bleibt einer.
      const nummer = NUMMER_RE.exec(s);
      const nachTabelle = REIHE_RE.test(s) && alle[i - 1]?.art === 'tabelle';
      const wieForm = nachTabelle || PUNKT_RE.test(s) || STRICH_RE.test(s) || /^#{1,2} /.test(s) || s.startsWith('> ') || s === '---' || TRENNER_RE.test(s);
      if (nummer && Number(nummer[2]) === z.naechste(nummer[1])) out.push(s.replace(/^(\s*\d+)\./, '$1\\.'));
      else out.push(wieForm ? s.replace(/^(\s*)(?=\S)/, '$1\\') : s);
      z.ende();
      continue;
    }
    z.ende();
    if (x.art === 'ueberschrift') out.push(`${'#'.repeat(x.stufe)} ${setzeSicher(x.stuecke)}`);
    else if (x.art === 'zitat') out.push(`> ${setzeSicher(x.stuecke)}`);
    else if (x.art === 'linie') out.push('---');
    else {
      const reihe = (r: Stueck[][]) => `| ${r.map((c) => setzeSicher(c).replace(/\\?\|/g, '\\|')).join(' | ')} |`;
      const [erste, ...rest] = x.reihen;
      // Zwei Tabellen untereinander: ohne Leerzeile würde eine daraus.
      if (alle[i - 1]?.art === 'tabelle') out.push('');
      out.push(reihe(erste), `| ${erste.map(() => '---').join(' | ')} |`, ...rest.map(reihe));
    }
  }
  return out.join('\n');
}

// ——— Lesbar, ohne Zeichen ———

export const nurText = (alle: Stueck[]): string => alle.map((x) => ('text' in x ? x.text : x.titel)).join('');

/** Eine Zeile ohne ihre Zeichen — für Titel, Vorschau und Trefferzeile. */
export function klarzeile(s: string): string {
  const m = PUNKT_RE.exec(s) ?? STRICH_RE.exec(s);
  const kern = m ? m[m.length - 1] : /^#{1,2} /.test(s) ? s.replace(/^#+ /, '') : s.startsWith('> ') ? s.slice(2) : s === '---' || TRENNER_RE.test(s) ? '' : s;
  if (REIHE_RE.test(kern)) return zellen(kern).map((c) => nurText(stuecke(c))).filter(Boolean).join(' · ');
  return nurText(stuecke(kern));
}

/** Der ganze Text ohne Zeichen; Kästchen, Punkte und Nummern bleiben lesbar. */
export function klartext(body: string): string {
  const z = zaehler();
  return zeilen(body)
    .flatMap((x) => {
      if (x.art === 'punkt') {
        const nr = z.naechste(x.einzug);
        z.punkt(x.einzug, x.form === 'nummer');
        const vor = x.form === 'nummer' ? `${nr}.` : x.form === 'strich' ? '•' : x.done ? '☑' : '☐';
        return [`${x.einzug}${vor} ${nurText(x.stuecke)}`];
      }
      z.ende();
      if (x.art === 'tabelle') return x.reihen.map((r) => r.map(nurText).join('\t'));
      return [x.art === 'linie' ? '———' : nurText(x.stuecke)];
    })
    .join('\n');
}

/** Für andere Programme: gängiges Markdown. `titelVon` nennt Verknüpftes beim Namen. */
export function alsMarkdown(body: string): string {
  const inline = (alle: Stueck[]) =>
    setzeSicher(alle.map((x) => ('verweis' in x ? { text: x.titel } : x)))
      .replace(/(^|[^\\])__((?:\\.|[^\\])+?)__/g, '$1<u>$2</u>');
  const alle = zeilen(body);
  let ersteOffen = true;
  const ohneVerweise = (s: Stueck[]) => stuecke(inline(s));
  return alle
    .map((x, i) => {
      const vorListe = alle[i + 1]?.art === 'punkt' && x.art === 'absatz' && x.stuecke.length > 0;
      if (x.art === 'absatz' && ersteOffen && nurText(x.stuecke).trim()) {
        ersteOffen = false;
        return `# ${inline(x.stuecke)}\n`;
      }
      if (x.art === 'ueberschrift') {
        const stufe = ersteOffen ? 1 : x.stufe + 1;
        ersteOffen = false;
        return `${'#'.repeat(stufe)} ${inline(x.stuecke)}`;
      }
      if (x.art === 'absatz') return inline(x.stuecke) + (vorListe ? '\n' : '');
      if (x.art === 'punkt' && x.form === 'strich') return `${x.einzug}- ${inline(x.stuecke)}`;
      if (x.art === 'zitat') return `> ${inline(x.stuecke)}`;
      if (x.art === 'tabelle') return schreibe([{ ...x, reihen: x.reihen.map((r) => r.map(ohneVerweise)) }]);
      if (x.art === 'punkt' && x.form === 'check') return `${x.einzug}- [${x.done ? 'x' : ' '}] ${inline(x.stuecke)}`;
      if (x.art === 'punkt') return `${x.einzug}1. ${inline(x.stuecke)}`;
      return '\n---\n';
    })
    .join('\n');
}

/**
 * Was der Assistent an einer bestehenden Notiz neu geschrieben hat. Zeilen, die
 * schon so dastanden, bleiben unberührt: „- Milch“ ist in Stoa ein offener Punkt,
 * aus fremdem Text wäre es eine Aufzählung.
 */
export function umgeschrieben(neu: string, alt: string): string {
  const da = new Set(alt.split('\n'));
  const roh = neu.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
  const vorher = roh.split('\n');
  return ausMarkdown(roh, true).split('\n').map((z, i) => (da.has(vorher[i]) ? vorher[i] : z)).join('\n');
}

/** Fremdes Markdown (Eingefügtes, Antworten des Assistenten) in Stoas Schreibweise:
 *  „- “ ist dort eine Aufzählung, hier ein offener Punkt. `eigen`: der
 *  Text kennt Stoas Überschriften und Unterstreichungen schon. */
export function ausMarkdown(text: string, eigen = false): string {
  let nr: number | null = null;
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((s) => {
      const check = /^(\s*)[-*+] \[([ xX])\] (.*)$/.exec(s);
      if (check) return `${check[1]}- [${check[2] === ' ' ? ' ' : 'x'}] ${check[3]}`;
      const symbol = /^(\s*)([☐☑☒✓✔]|□)\s*(.*)$/.exec(s);
      if (symbol) return `${symbol[1]}- [${/[☐□]/.test(symbol[2]) ? ' ' : 'x'}] ${symbol[3]}`;
      const punkt = /^(\s*)[-+•◦‣⁃*]\s+(.*)$/.exec(s);
      if (punkt && !/^\s*[-*]\s*[-*]\s*[-*][-*\s]*$/.test(s)) return `${punkt[1].replace(/\t/g, '  ')}* ${punkt[2]}`;
      const kopf = /^(#{1,6})\s+(.*?)\s*#*$/.exec(s);
      if (kopf) return `${kopf[1].length <= (eigen ? 1 : 2) ? '#' : '##'} ${kopf[2]}`;
      if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(s)) return '---';
      // Viele schreiben „1.“ vor jede Zeile und überlassen das Zählen der Anzeige.
      const nummer = /^(\d{1,3})[.)]\s+(.*)$/.exec(s);
      if (nummer) {
        const n = Number(nummer[1]);
        nr = nr !== null && (n === 1 || n === nr + 1) ? nr + 1 : n;
        return `${nr}. ${nummer[2]}`;
      }
      if (s.trim() && !/^\s/.test(s)) nr = null;
      return eigen ? s : s.replace(/(^|\s)__(?=\S)(.+?)__(?=\W|$)/g, '$1**$2**').replace(/<\/?u>/g, '__');
    })
    .join('\n');
}

// ——— Tags ———

const TAG_RE = /(^|[\s(])#([\p{L}\p{N}_][\p{L}\p{N}_-]*)/gu;
const istTag = (w: string) => /\p{L}/u.test(w);

/** Wo in einer Zeile Tags stehen (ab dem „#“). */
export function tagStellen(s: string): { von: number; bis: number; tag: string }[] {
  return [...s.matchAll(TAG_RE)].filter((m) => istTag(m[2])).map((m) => {
    const von = m.index + m[1].length;
    const wort = m[2].replace(/-+$/, '');
    return { von, bis: von + 1 + wort.length, tag: normalizeTag(wort) };
  });
}
export const tagsVon = (body: string): string[] => (body.includes('#') ? [...new Set(tagStellen(zeilen(body).map((x) => (x.art === 'tabelle' ? x.reihen.flat().map(nurText).join(' ') : x.art === 'linie' ? '' : nurText(x.stuecke))).join('\n')).map((t) => t.tag))] : []);

/** Benennt einen Tag um; null nimmt nur das „#“ weg, das Wort bleibt im Satz. */
const NUR_TAGS = /^[ \t]*#[\p{L}\p{N}_][\p{L}\p{N}_-]*(?:[ \t]+#[\p{L}\p{N}_][\p{L}\p{N}_-]*)*[ \t]*$/u;

/** Tags kommen ans Ende: in die Zeile, die dort schon nur Tags trägt, sonst in eine neue. */
export function tagsDazu(body: string, tags: string[]): string {
  const da = tagsVon(body);
  const neu = [...new Set(tags.map(normalizeTag))].filter((t) => t && !da.includes(t)).map((t) => `#${t}`).join(' ');
  if (!neu) return body;
  const b = body.trimEnd();
  const letzte = b.slice(b.lastIndexOf('\n') + 1);
  return `${b}${b.includes('\n') && NUR_TAGS.test(letzte) ? ' ' : '\n\n'}${neu}`;
}

export function tagErsetzen(body: string, alt: string, neu: string | null): string {
  if (neu === null) {
    // In einer Zeile, die nur Tags trägt, bliebe sonst ein Wort ohne Sinn zurück.
    const alle = body.split('\n');
    const rest = alle.flatMap((z) => {
      if (!NUR_TAGS.test(z)) return [z];
      const da = z.trim().split(/\s+/);
      const bleibt = da.filter((t) => normalizeTag(t.slice(1).replace(/-+$/, '')) !== alt);
      return bleibt.length === da.length ? [z] : bleibt.length > 0 ? [bleibt.join(' ')] : [];
    });
    body = rest.length < alle.length ? rest.join('\n').trimEnd() : rest.join('\n');
  }
  return body.replace(TAG_RE, (ganz, vor: string, wort: string) => {
    const kern = wort.replace(/-+$/, '');
    if (normalizeTag(kern) !== alt) return ganz;
    return `${vor}${neu === null ? kern : `#${neu}`}${wort.slice(kern.length)}`;
  });
}

// ——— Verknüpfungen ———

export type VerweisArt = 'notiz' | 'person' | 'aufgabe' | 'liste' | 'termin';
export type VerweisZiel = { art: VerweisArt; id: string; abschnitt?: string };

export const zielText = (z: VerweisZiel): string =>
  `${z.art}/${encodeURIComponent(z.id)}${z.abschnitt ? `#${encodeURIComponent(z.abschnitt)}` : ''}`.replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));

export function zielVon(s: string): VerweisZiel | null {
  const m = /^(notiz|person|aufgabe|liste|termin)\/([^#]+)(?:#(.*))?$/.exec(s);
  if (!m) return null;
  try {
    return { art: m[1] as VerweisArt, id: decodeURIComponent(m[2]), ...(m[3] ? { abschnitt: decodeURIComponent(m[3]) } : {}) };
  } catch {
    return null;
  }
}

export const alsVerweis = (z: VerweisZiel, titel: string): string => schreibe([{ art: 'absatz', stuecke: [{ verweis: zielText(z), titel }] }]);

const kopfVon = (z: VerweisZiel) => `](stoa:${zielText({ art: z.art, id: z.id })}`;
export function erwaehnt(body: string, z: VerweisZiel): boolean {
  if (!body?.includes('](stoa:')) return false;
  const k = kopfVon(z);
  for (let i = body.indexOf(k); i !== -1; i = body.indexOf(k, i + 1)) if (/[)#]/.test(body[i + k.length] ?? '')) return true;
  return false;
}
/** Ein Ziel hat eine neue Kennung bekommen (Termine, die umziehen). */
export function verweisUmhaengen(body: string, art: VerweisArt, alt: string, neu: string): string {
  const a = { art, id: alt };
  return erwaehnt(body, a) ? body.split(`${kopfVon(a)})`).join(`${kopfVon({ art, id: neu })})`).split(`${kopfVon(a)}#`).join(`${kopfVon({ art, id: neu })}#`) : body;
}

/** Überschriften einer Notiz — Ziele für Verweise auf einen Abschnitt. */
export const abschnitte = (body: string): string[] =>
  zeilen(body).flatMap((x) => (x.art === 'ueberschrift' ? [nurText(x.stuecke).trim()] : [])).filter(Boolean);

/** Punkte, die auf eine Aufgabe zeigen, sind so weit wie sie. */
export function mitAufgabenStand(body: string, erledigt: (id: string) => boolean | undefined): string {
  if (!body.includes('](stoa:aufgabe/')) return body;
  return body
    .split('\n')
    .map((s) => {
      const m = PUNKT_RE.exec(s);
      const x = m && stuecke(m[3]);
      const id = x && aufgabeVon(x);
      const e = id ? erledigt(id) : undefined;
      return m && e !== undefined ? `${m[1]}- [${e ? 'x' : ' '}] ${m[3]}` : s;
    })
    .join('\n');
}
/** Besteht ein Punkt NUR aus dem Verweis auf eine Aufgabe, ist er diese Aufgabe. */
export function aufgabeVon(alle: Stueck[]): string | null {
  const echt = alle.filter((x) => 'verweis' in x || x.text.trim());
  const z = echt.length === 1 && 'verweis' in echt[0] ? zielVon(echt[0].verweis) : null;
  return z?.art === 'aufgabe' ? z.id : null;
}
