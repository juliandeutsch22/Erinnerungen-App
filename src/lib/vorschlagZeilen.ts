// vorschlagZeilen.ts — was auf einer Vorschlagskarte steht und was davon
// übrig bleibt, wenn man Zeilen abwählt. Zeile, Chat, Woche, Braindump und
// Sprechen führten dieselbe Filterliste je für sich; ein neues Feld in nur
// vieren davon hieße, dass die fünfte Abgewähltes trotzdem schreibt.
import type { Task } from '@/data/types';
import {
  describeListenAenderung, describeNeuerOrdner, describeNeueNotiz, describeNotizAenderung, describeOrdnerAenderung, describePerson, describeTagAenderung, describeTerminAenderung,
} from '@/lib/aenderungen';
import { type AssistantAction, describeAenderung, describeExtras, describeSchritte, resolveTaskHandle, terminUnter } from '@/lib/assistant';
import { formatDueDate } from '@/lib/dates';
import { describeBuchungAenderung, describeEintrag } from '@/lib/haushaltAssistent';
import { noteTitle } from '@/lib/noteLogic';

export type VorschlagZeile = {
  /** Schlüssel für die Abwahl: Buchstabe des Felds und Stelle darin. */
  key: string;
  titel: string;
  unter?: string;
  art: string;
  /** Nur Neues hat einen Schnell-Editor; Änderungen lassen sich abwählen. */
  editierbar: boolean;
};

/** Feld → Buchstabe im Schlüssel. Neue Felder gehören HIERHER, dann stimmen
 *  Abwahl und Anzahl überall. */
const BUCHSTABE: Record<keyof AssistantAction, string> = {
  listen: 'l',
  listenAenderungen: 'g',
  personen: 'p',
  aenderungen: 'x',
  terminAenderungen: 'v',
  notizAenderungen: 'm',
  aufgaben: 'a',
  termine: 't',
  notizen: 'n',
  checkliste: 'c',
  ordner: 'o',
  ordnerAenderungen: 'q',
  tagAenderungen: 'h',
  buchungen: 'b',
  buchungAenderungen: 'u',
};

/** Der Vorschlag ohne die abgewählten Zeilen. */
export function nurGewaehlte(a: AssistantAction, abgewaehlt: Set<string>): AssistantAction {
  return Object.fromEntries(
    (Object.keys(BUCHSTABE) as (keyof AssistantAction)[]).map((feld) => [feld, a[feld].filter((_, i) => !abgewaehlt.has(`${BUCHSTABE[feld]}${i}`))]),
  ) as AssistantAction;
}

/** Das Gegenstück: nur die abgewählten Zeilen, oder null, wenn es keine gibt. */
export function nurAbgewaehlte(a: AssistantAction, abgewaehlt: readonly string[]): AssistantAction | null {
  const weg = new Set(abgewaehlt);
  const b = Object.fromEntries(
    (Object.keys(BUCHSTABE) as (keyof AssistantAction)[]).map((feld) => [feld, a[feld].filter((_, i) => weg.has(`${BUCHSTABE[feld]}${i}`))]),
  ) as AssistantAction;
  return anzahlVorschlaege(b) > 0 ? b : null;
}

export const anzahlVorschlaege = (a: AssistantAction): number =>
  (Object.keys(BUCHSTABE) as (keyof AssistantAction)[]).reduce((n, feld) => n + a[feld].length, 0);

/** Die Vorschläge als lesbare Zeilen: erst Listen und Personen, dann was sich
 *  an Bestehendem ändert, dann Neues. */
export function vorschlagZeilen(a: AssistantAction, tasks: Task[], today: string): VorschlagZeile[] {
  const tag = (d: string) => formatDueDate(d, today);
  const zeilen = <T,>(feld: keyof AssistantAction, alle: T[], art: string, bau: (x: T) => { titel: string; unter?: string }, editierbar = false): VorschlagZeile[] =>
    alle.map((x, i) => {
      const { titel, unter } = bau(x);
      return { key: `${BUCHSTABE[feld]}${i}`, titel, unter: unter || undefined, art, editierbar };
    });

  return [
    ...zeilen('listen', a.listen, 'Projekt', (l) => ({ titel: l.name, unter: [l.ziel ?? '', l.deadline ? `bis ${tag(l.deadline)}` : ''].filter(Boolean).join(' · ') })),
    ...zeilen('listenAenderungen', a.listenAenderungen, 'Liste', (c) => ({ titel: c.name, unter: describeListenAenderung(c, tag) })),
    ...zeilen('personen', a.personen, 'Person', (p) => ({ titel: p.name, unter: describePerson(p) || 'neu anlegen' })),
    ...zeilen('ordner', a.ordner, 'Ordner', (o) => ({ titel: o.name, unter: describeNeuerOrdner(o) })),
    ...zeilen('ordnerAenderungen', a.ordnerAenderungen, 'Ordner ändern', (c) => ({ titel: c.name, unter: describeOrdnerAenderung(c) })),
    ...zeilen('tagAenderungen', a.tagAenderungen, 'Tag ändern', (c) => ({ titel: `#${c.tag}`, unter: describeTagAenderung(c) })),
    ...zeilen('aenderungen', a.aenderungen, 'Aufgabe ändern', (c) => {
      const t = resolveTaskHandle(c.handle, tasks);
      // Unbekanntes ehrlich anzeigen — es wird beim Übernehmen übersprungen,
      // statt still zu verschwinden.
      return t ? { titel: t.title, unter: describeAenderung(c, tag, a.termine) } : { titel: 'Unbekannte Aufgabe', unter: 'Nicht mehr gefunden — wird übersprungen' };
    }),
    ...zeilen('terminAenderungen', a.terminAenderungen, a.terminAenderungen.every((c) => c.absagen) ? 'Termin absagen' : 'Termin ändern', (c) => ({
      titel: c.bezug?.titel ?? 'Termin',
      unter: describeTerminAenderung(c, tag),
    })),
    ...zeilen('notizAenderungen', a.notizAenderungen, 'Notiz ändern', (c) => ({ titel: c.bezug?.titel ?? 'Notiz', unter: describeNotizAenderung(c, a.termine) })),
    ...zeilen(
      'aufgaben',
      a.aufgaben,
      'Aufgabe',
      (t) => ({
        titel: t.titel,
        unter: [t.datum ? tag(t.datum) : '', t.zeit ? `${t.zeit} Uhr` : '', t.liste ? `→ ${t.liste}` : '', describeSchritte(t.schritte) ?? '', describeExtras(t, tag, a.termine) ?? '']
          .filter(Boolean)
          .join(' · '),
      }),
      true,
    ),
    ...zeilen('termine', a.termine, 'Termin', (t) => ({ titel: t.titel, unter: terminUnter(t, tag) }), true),
    ...zeilen('notizen', a.notizen, 'Notiz', (n) => ({ titel: noteTitle(n.text), unter: describeNeueNotiz(n, a.termine) }), true),
    ...zeilen('buchungAenderungen', a.buchungAenderungen, 'Haushaltsbuch ändern', (c) => ({ titel: c.bezug?.titel ?? 'Eintrag', unter: describeBuchungAenderung(c, tag) })),
    ...zeilen('buchungen', a.buchungen, 'Haushaltsbuch', (n) => ({ titel: n.titel, unter: describeEintrag(n, tag) }), true),
    ...zeilen('checkliste', a.checkliste, 'Checkliste', (c) => ({ titel: c })),
  ];
}
