// haushaltAssistent.ts — das Haushaltsbuch aus Sicht des Assistenten: was er zu
// sehen bekommt, wie seine Vorschläge auf der Karte lauten und was sie an einem
// Eintrag ändern. Rein und prüfbar; geschrieben wird in applyActions.ts.
import type { Buchung, NeueBuchung, Rrule } from '@/data/types';
import { addDays, anchorWeekdayRrule, daysBetween, echterTag, isAfterCompletionRule, isWeekdayRule, naechsterSollTag, rruleLabel } from '@/lib/dates';
import {
  alleMale, alleVorkommen, bilanz, type BuchungFelder, euro, jeKategorie, type Kategorie, kategorieVon, kategorieVorschlag, mitVorzeichen, monatVon, naechstesMal, type Vorkommen, vorkommen,
} from '@/lib/haushalt';

/** Was der Assistent vom Haushaltsbuch kennt. Fehlt es, ist es ausgeschaltet. */
export type HaushaltStand = { kategorien: Kategorie[]; buchungen: Buchung[] };

export type Richtung = 'ausgabe' | 'einnahme';
const RICHTUNG: Record<Richtung, Buchung['art']> = { ausgabe: 'aus', einnahme: 'ein' };

/** Beträge stehen hier in EURO, wie das Modell sie nennt; Cent werden es erst beim Übernehmen. */
export type NeuerEintrag = {
  titel: string;
  betrag: number;
  art: Richtung;
  datum?: string;
  kategorie?: string;
  wiederholung?: Rrule;
  wiederholung_bis?: string;
  notiz?: string;
  person?: string;
  liste?: string;
};

export type BuchungBezug = { id: string; titel: string; serie?: boolean };

export type BuchungAenderung = {
  handle: string;
  bezug?: BuchungBezug;
  /** Bei Wiederkehrendem: nur dieses eine Mal … */
  nur_am?: string;
  /** … oder ab diesem Tag. */
  ab?: string;
  titel?: string;
  betrag?: number;
  art?: Richtung;
  datum?: string;
  kategorie?: string;
  wiederholung?: Rrule | null;
  wiederholung_bis?: string | null;
  notiz?: string | null;
  person?: string | null;
  liste?: string | null;
  papierkorb?: true;
};

export const buchungKuerzel = (id: string): string => `B-${id.slice(-6)}`;

/** null bei unbekannt oder mehrdeutig — nie raten. */
export function findeBuchungKuerzel(h: string, alle: readonly Buchung[]): Buchung | null {
  const treffer = alle.filter((b) => b.deletedAt === null && buchungKuerzel(b.id).toLowerCase() === h.trim().toLowerCase());
  return treffer.length === 1 ? treffer[0] : null;
}

const cent = (euroBetrag: number): number => Math.round(euroBetrag * 100);
const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const findeKategorie = (name: string, art: Buchung['art'], kategorien: readonly Kategorie[]): Kategorie | undefined => kategorien.find((k) => k.art === art && gleich(k.name, name));

/** Die genannte Kategorie, sonst die übliche für diesen Titel. */
const kategorieFuer = (x: { titel: string; art: Buchung['art']; kategorie?: string }, stand: HaushaltStand): string =>
  (x.kategorie && findeKategorie(x.kategorie, x.art, stand.kategorien)?.id) || kategorieVorschlag(x.titel, x.art, stand.buchungen, stand.kategorien);

/** Damit auf der Karte steht, was wirklich eingetragen wird. */
export function mitKategorie(n: NeuerEintrag, stand: HaushaltStand): NeuerEintrag {
  const art = RICHTUNG[n.art];
  return { ...n, kategorie: kategorieVon(stand.kategorien, { kategorie: kategorieFuer({ ...n, art }, stand), art }).name };
}

// ——— Auf der Karte ———

export function describeEintrag(n: NeuerEintrag, fmt: (d: string) => string): string {
  return [
    mitVorzeichen(cent(n.betrag), RICHTUNG[n.art], true),
    n.datum ? fmt(n.datum) : '',
    n.kategorie ?? '',
    n.wiederholung ? `${rruleLabel(n.wiederholung)}${n.wiederholung_bis ? ` bis ${fmt(n.wiederholung_bis)}` : ''}` : '',
    n.liste ? `→ ${n.liste}` : '',
    n.person ? `Person: ${n.person}` : '',
    n.notiz ?? '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Rechnet die Änderung an der Serie? Dann bleibt, was schon war, wie es war. */
const verschiebtGeld = (c: BuchungAenderung): boolean => c.betrag !== undefined || c.art !== undefined || c.datum !== undefined || !!c.wiederholung;

export function describeBuchungAenderung(c: BuchungAenderung, fmt: (d: string) => string): string {
  const oder = (w: string | null | undefined, mit: string, ohne: string) => (w ? `${mit}${w}` : w === null ? ohne : '');
  const endet = c.papierkorb || c.wiederholung === null;
  const wann = !c.bezug?.serie ? '' : c.nur_am ? `nur am ${fmt(c.nur_am)}` : c.ab ? `ab ${fmt(c.ab)}` : (endet && !c.papierkorb) || (!endet && verschiebtGeld(c)) ? 'ab jetzt' : c.papierkorb ? 'ganze Serie' : '';
  if (endet) {
    const was = !c.bezug?.serie || (c.papierkorb && !c.nur_am && !c.ab) ? 'in den Papierkorb' : c.papierkorb && c.nur_am ? 'entfällt' : 'nicht mehr wiederholen';
    return [wann, was].filter(Boolean).join(' · ');
  }
  return [
    wann,
    c.betrag === undefined ? '' : `Betrag ${euro(cent(c.betrag), true)}`,
    c.art ? (c.art === 'einnahme' ? 'ist eine Einnahme' : 'ist eine Ausgabe') : '',
    c.titel ? `umbenennen in „${c.titel}“` : '',
    c.datum ? `auf ${fmt(c.datum)}` : '',
    c.kategorie ? `Kategorie ${c.kategorie}` : '',
    c.wiederholung ? rruleLabel(c.wiederholung) : '',
    c.wiederholung_bis ? `bis ${fmt(c.wiederholung_bis)}` : c.wiederholung_bis === null ? 'ohne Ende' : '',
    oder(c.liste, '→ ', 'von der Liste lösen'),
    oder(c.person, 'Person: ', 'Person lösen'),
    oder(c.notiz, 'Notiz: ', 'Notiz entfernen'),
  ]
    .filter(Boolean)
    .join(' · ');
}

// ——— Was daraus wird ———

/** Ein neuer Eintrag. Geld fließt nach dem Kalender: „nach Erledigung“ gibt es nicht. */
export function neueBuchungAus(n: NeuerEintrag, stand: HaushaltStand, today: string, bezug: Pick<NeueBuchung, 'personId' | 'listId' | 'taskId'>): NeueBuchung {
  const art = RICHTUNG[n.art];
  const rrule = n.wiederholung && !isAfterCompletionRule(n.wiederholung) ? n.wiederholung : null;
  const datum = n.datum ?? today;
  return {
    betrag: cent(n.betrag),
    art,
    titel: n.titel,
    kategorie: kategorieFuer({ ...n, art }, stand),
    datum: isWeekdayRule(rrule) ? anchorWeekdayRrule(datum, rrule) : datum,
    rrule,
    bis: rrule ? (n.wiederholung_bis ?? null) : null,
    notiz: n.notiz ?? null,
    ...bezug,
  };
}

/** Was an einem Eintrag geschieht — dieselben Schritte wie von Hand. */
export type BuchungSchritt =
  | { was: 'patch'; patch: Partial<Omit<Buchung, 'id'>> }
  | { was: 'mal'; tag: string; betrag: number | null }
  | { was: 'malAnders'; tag: string; felder: BuchungFelder }
  | { was: 'ab'; v: Vorkommen; felder: BuchungFelder }
  | { was: 'beenden'; tag: string };

/**
 * Die Änderung am Stand von jetzt. `null`: das Mal, um das es ging, gibt es nicht
 * (mehr). Ohne Angabe gilt eine Änderung an Betrag oder Takt ab dem nächsten Mal —
 * eine teurere Miete darf nicht rückwirkend das alte Jahr verteuern.
 */
export function buchungSchritt(b: Buchung, c: BuchungAenderung, stand: HaushaltStand, today: string, ziel: { personId?: string | null; listId?: string | null }): BuchungSchritt | null {
  const weg = { was: 'patch', patch: { deletedAt: new Date().toISOString() } } as const;
  const art = c.art ? RICHTUNG[c.art] : b.art;
  const titel = c.titel ?? b.titel;
  const rrule = c.wiederholung && !isAfterCompletionRule(c.wiederholung) ? c.wiederholung : b.rrule;
  const felder = (datum: string, betrag: number): BuchungFelder => ({
    betrag: c.betrag === undefined ? betrag : cent(c.betrag),
    art,
    titel,
    kategorie: c.kategorie || art !== b.art ? kategorieFuer({ titel, art, kategorie: c.kategorie }, stand) : b.kategorie,
    datum: isWeekdayRule(rrule) && c.wiederholung ? anchorWeekdayRrule(c.datum ?? datum, rrule) : (c.datum ?? datum),
    rrule,
    bis: rrule ? (c.wiederholung_bis === undefined ? b.bis : c.wiederholung_bis) : null,
    notiz: c.notiz === undefined ? b.notiz : c.notiz,
    personId: ziel.personId === undefined ? b.personId : ziel.personId,
    listId: ziel.listId === undefined ? b.listId : ziel.listId,
    taskId: b.taskId,
  });

  if (!b.rrule) return c.papierkorb ? weg : { was: 'patch', patch: felder(b.datum, b.betrag) };

  if (c.nur_am) {
    const [v] = vorkommen(b, c.nur_am, c.nur_am);
    if (!v) return null;
    if (c.papierkorb) return { was: 'mal', tag: v.tag, betrag: null };
    const nurBetrag = Object.entries(c).every(([k, w]) => w === undefined || ['handle', 'bezug', 'nur_am', 'ab', 'betrag'].includes(k));
    if (nurBetrag) return { was: 'mal', tag: v.tag, betrag: cent(c.betrag!) };
    return { was: 'malAnders', tag: v.tag, felder: felder(v.tag, v.betrag) };
  }
  if (c.papierkorb && !c.ab) return weg;
  if (c.papierkorb || c.wiederholung === null) {
    const v = naechstesMal(b, c.ab ?? today);
    return v && { was: 'beenden', tag: v.tag };
  }
  if (!c.ab && !verschiebtGeld(c)) return { was: 'patch', patch: alleMale(b, felder(echterTag(b.datum), b.betrag)) };

  const v = naechstesMal(b, c.ab ?? today);
  if (!v) return null;
  const f = felder(v.tag, b.betrag);
  // „Künftig am 5.“, gesagt am 2.: das Mal vom Ersten ist schon vorbei, der Fünfte
  // dieses Monats käme doppelt. Dann beginnt es beim nächsten.
  const vorher = vorkommen(b, echterTag(b.datum), addDays(v.tag, -1)).at(-1)?.tag;
  while (vorher && f.rrule && f.datum < v.tag && daysBetween(vorher, f.datum) < daysBetween(f.datum, v.tag)) f.datum = naechsterSollTag(f.datum, f.rrule);
  return { was: 'ab', v, felder: f };
}

// ——— Was er zu sehen bekommt ———

const datumKurz = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}`;

function zeile(v: Vorkommen, stand: HaushaltStand, today: string, name: Namen): string {
  const b = v.buchung;
  return `- ${[
    `[${buchungKuerzel(b.id)}] ${datumKurz(v.tag)} ${b.titel} ${mitVorzeichen(v.betrag, b.art, true)}`,
    kategorieVon(stand.kategorien, b).name,
    b.rrule ? `${rruleLabel(b.rrule)} seit ${datumKurz(echterTag(b.datum))}${b.bis ? ` bis ${datumKurz(b.bis)}` : ''}` : '',
    v.tag > today ? 'kommt noch' : '',
    (b.personId && name.person(b.personId)) || '',
    b.listId && name.liste(b.listId) ? `Liste „${name.liste(b.listId)}“` : '',
    b.notiz ? `Notiz: ${b.notiz.replace(/\s+/g, ' ').slice(0, 200)}` : '',
  ]
    .filter(Boolean)
    .join(' · ')}`;
}

export type Namen = { person: (id: string) => string | undefined; liste: (id: string) => string | undefined };

const summen = (alle: readonly Vorkommen[]): string => {
  const { ein, aus, rest } = bilanz(alle);
  return `Einnahmen ${euro(ein, true)}, Ausgaben ${euro(aus, true)}, übrig ${euro(rest, true)}`;
};

/** Der laufende Monat und was regelmäßig kommt. Einzelnes holt das Werkzeug. */
export function haushaltUeberblick(stand: HaushaltStand, today: string, name: Namen): string {
  const { von, bis } = monatVon(today);
  const monat = alleVorkommen(stand.buchungen, von, bis);
  const kategorien = jeKategorie(monat, stand.kategorien, 'aus', true).map(({ kategorie: k, summe }) => `${k.name} ${euro(summe, true)}${k.budget ? ` von ${euro(k.budget, true)}` : ''}`);
  const serien = stand.buchungen.flatMap((b) => (b.deletedAt === null && b.rrule ? (naechstesMal(b, today) ?? []) : [])).sort((a, b) => (a.tag < b.tag ? -1 : 1));
  return [
    `Haushaltsbuch, ${datumKurz(von)} bis ${datumKurz(bis)} (samt dem, was noch kommt): ${summen(monat)}.`,
    ...(kategorien.length ? [`Ausgaben je Kategorie: ${kategorien.join(', ')}.`] : []),
    ...(serien.length ? ['Regelmäßig, mit dem nächsten Mal:', ...serien.slice(0, 25).map((v) => zeile(v, stand, today, name))] : []),
    ...(serien.length > 25 ? [`- … und ${serien.length - 25} weitere (haushalt_ansehen)`] : []),
  ].join('\n');
}

export type HaushaltSuche = { von?: string; bis?: string; text?: string; kategorie?: string; art?: Richtung; person?: string; liste?: string };

/** Summen und Einträge eines Zeitraums. Gerechnet wird hier: Modelle verzählen sich. */
export function haushaltSuchen(s: HaushaltSuche, stand: HaushaltStand, today: string, name: Namen, max = 25): string {
  const vorgabe = monatVon(today);
  const von = s.von ?? (s.bis ? monatVon(s.bis).von : vorgabe.von);
  const bis = s.bis ?? (von > vorgabe.bis ? monatVon(von).bis : vorgabe.bis);
  const kategorie = s.kategorie;
  if (kategorie && !stand.kategorien.some((k) => gleich(k.name, kategorie))) return `Eine Kategorie „${kategorie}“ gibt es nicht. Vorhanden: ${stand.kategorien.map((k) => k.name).join(', ')}.`;
  const worte = (s.text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const alle = alleVorkommen(stand.buchungen, von, bis).filter(({ buchung: b }) => {
    const k = kategorieVon(stand.kategorien, b).name;
    const heu = `${b.titel} ${b.notiz ?? ''} ${k}`.toLowerCase();
    return (
      (!kategorie || gleich(k, kategorie)) &&
      (!s.art || RICHTUNG[s.art] === b.art) &&
      (!s.person || !!(b.personId && name.person(b.personId)?.toLowerCase().includes(s.person.toLowerCase()))) &&
      (!s.liste || !!(b.listId && gleich(name.liste(b.listId) ?? '', s.liste))) &&
      worte.every((w) => heu.includes(w))
    );
  });
  const zeitraum = `${datumKurz(von)} bis ${datumKurz(bis)}`;
  if (alle.length === 0) return `Keine Einträge vom ${zeitraum}.`;
  const bisHeute = alle.filter((v) => v.tag <= today);
  const monate = [...new Set(alle.map((v) => v.tag.slice(0, 7)))].sort();
  const jeKat = (['aus', 'ein'] as const).flatMap((art) => jeKategorie(alle, stand.kategorien, art).map(({ kategorie: k, summe }) => `${k.name} ${mitVorzeichen(summe, art, true)}`));
  return [
    `${zeitraum}, ${alle.length} ${alle.length === 1 ? 'Eintrag' : 'Einträge'}: ${summen(alle)}.`,
    ...(bisHeute.length < alle.length ? [`Davon bis heute: ${summen(bisHeute)}.`] : []),
    `Je Kategorie: ${jeKat.join(', ')}.`,
    ...(monate.length > 1 ? [`Je Monat: ${monate.slice(-36).map((m) => `${m} (${summen(alle.filter((v) => v.tag.startsWith(m)))})`).join('; ')}.`] : []),
    ...alle.slice(0, max).map((v) => zeile(v, stand, today, name)),
    ...(alle.length > max ? [`… und ${alle.length - max} ältere, in den Summen enthalten`] : []),
  ].join('\n');
}
