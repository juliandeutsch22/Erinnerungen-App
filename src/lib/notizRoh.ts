// notizRoh.ts — die Befehle des Editors auf dem gespeicherten Text. So arbeitet
// die iPhone-App; im Browser formt ProseMirror den Text direkt.
import type { Stil } from '@/lib/notizForm';

const ZEICHEN: Record<Stil, string> = { fett: '**', kursiv: '*', unter: '__', durch: '~~', marker: '==' };
const FORM_RE = /^(\s*)(?:(?:- \[[ x]\](?: |$)|- |\* |\d{1,4}\. )|(?:#{1,2} |> ))?/;

export type RohForm = 'absatz' | 'titel1' | 'titel2' | 'zitat' | 'check' | 'strich' | 'nummer';
export type RohBefehl = Stil | RohForm | 'linie' | 'tabelle' | 'einruecken' | 'ausruecken';
export type RohStand = { text: string; von: number; bis: number };

export function formVon(zeile: string): RohForm {
  if (/^\s*- /.test(zeile)) return 'check';
  if (/^\s*\* /.test(zeile)) return 'strich';
  if (/^\s*\d{1,4}\. /.test(zeile)) return 'nummer';
  if (zeile.startsWith('# ')) return 'titel1';
  if (zeile.startsWith('## ')) return 'titel2';
  return zeile.startsWith('> ') ? 'zitat' : 'absatz';
}

const VOR: Record<RohForm, (nr: number) => string> = {
  absatz: () => '',
  titel1: () => '# ',
  titel2: () => '## ',
  zitat: () => '> ',
  check: () => '- [ ] ',
  strich: () => '* ',
  nummer: (n) => `${n}. `,
};

export function rohBefehl({ text, von, bis }: RohStand, b: RohBefehl): RohStand {
  if (b in ZEICHEN) {
    const z = ZEICHEN[b as Stil];
    let [a, e] = [von, bis];
    if (a === e) {
      a -= /[\p{L}\p{N}]*$/u.exec(text.slice(0, a))![0].length;
      e += /^[\p{L}\p{N}]*/u.exec(text.slice(e))![0].length;
    }
    // Nur innerhalb einer Zeile und ohne Leerraum am Rand gilt ein Zeichen.
    const roh = text.slice(a, e);
    a += roh.length - roh.trimStart().length;
    e = a + roh.trim().length;
    if (a >= e || text.slice(a, e).includes('\n')) return { text, von, bis };
    if (text.slice(a - z.length, a) === z && text.slice(e, e + z.length) === z) {
      return { text: text.slice(0, a - z.length) + text.slice(a, e) + text.slice(e + z.length), von: a - z.length, bis: e - z.length };
    }
    return { text: text.slice(0, a) + z + text.slice(a, e) + z + text.slice(e), von: a + z.length, bis: e + z.length };
  }

  const anfang = text.lastIndexOf('\n', von - 1) + 1;
  const n = text.indexOf('\n', bis);
  const ende = n === -1 ? text.length : n;
  const alt = text.slice(anfang, ende).split('\n');
  if (b === 'linie' || b === 'tabelle') {
    const neu = b === 'linie' ? '---\n' : '|  |  |\n| --- | --- |\n|  |  |\n';
    const leer = alt.length === 1 && alt[0] === '' && anfang > 0;
    const vor = text.slice(0, leer ? anfang : ende) + (leer ? '' : '\n');
    const wo = vor.length + (b === 'linie' ? neu.length : 2);
    return { text: vor + neu + text.slice(ende).replace(/^\n/, ''), von: wo, bis: wo };
  }
  let neu: string[];
  if (b === 'einruecken' || b === 'ausruecken') {
    neu = alt.map((z) => (!/^(check|strich|nummer)$/.test(formVon(z)) ? z : b === 'einruecken' ? `  ${z}` : z.replace(/^(\t| {1,2})/, '')));
  } else {
    const form = b as RohForm;
    const schon = form !== 'absatz' && alt.every((z) => formVon(z) === form);
    neu = alt.map((z, i) => {
      const einzug = /^\s*/.exec(z)![0];
      const kern = z.replace(FORM_RE, '');
      if (schon) return kern;
      return (/^(check|strich|nummer)$/.test(form) ? einzug : '') + VOR[form](i + 1) + kern;
    });
  }
  const weg = neu[0].length - alt[0].length;
  const gesamt = neu.join('\n').length - alt.join('\n').length;
  return { text: text.slice(0, anfang) + neu.join('\n') + text.slice(ende), von: Math.max(anfang, von + weg), bis: Math.max(anfang, bis + gesamt) };
}

/** Enter in einer Liste führt sie fort; auf einem leeren Punkt endet sie. */
export function rohUmbruch(text: string, cursor: number): RohStand | null {
  const anfang = text.lastIndexOf('\n', cursor - 1) + 1;
  const zeile = text.slice(anfang, cursor);
  const m = /^(\s*)(\* |(\d{1,4})\. |> )(.*)$/.exec(zeile);
  if (!m) return null;
  if (!m[4].trim()) return { text: text.slice(0, anfang) + text.slice(cursor), von: anfang, bis: anfang };
  const vor = m[1] + (m[3] ? `${Number(m[3]) + 1}. ` : m[2]);
  const wo = cursor + 1 + vor.length;
  return { text: `${text.slice(0, cursor)}\n${vor}${text.slice(cursor)}`, von: wo, bis: wo };
}
