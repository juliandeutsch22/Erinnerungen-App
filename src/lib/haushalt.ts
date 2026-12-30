// haushalt.ts — das Haushaltsbuch: rechnen, lesen, vorschlagen. Rein und prüfbar.
//
// Beträge sind ganze Cent: mit Kommazahlen summieren sich Rundungsfehler.
import type { Buchung, NeueBuchung, Rrule } from '@/data/types';
import { addDays, addMonths, echterTag, formatDatum, isAfterCompletionRule, naechsterSollTag, parseDateStr, rruleLabel, toDateStr } from '@/lib/dates';
import { routeInput, WURF_LAENGE } from '@/lib/inputRoute';
import { parseQuickAdd } from '@/lib/quickAddParser';

export type Kategorie = {
  id: string;
  name: string;
  /** Name aus `KATEGORIE_ICONS` (components/haushalt/icons.ts). */
  icon: string;
  art: Buchung['art'];
  /** Was im Monat dafür vorgesehen ist, in Cent. */
  budget: number | null;
};

/** Auffangbecken je Richtung; beide lassen sich nicht löschen. */
export const SONSTIGES = { aus: 'sonstiges', ein: 'einnahme' } as const;

export const KATEGORIEN_VORGABE: Kategorie[] = [
  { id: 'lebensmittel', name: 'Lebensmittel', icon: 'einkauf', art: 'aus', budget: null },
  { id: 'wohnen', name: 'Wohnen', icon: 'haus', art: 'aus', budget: null },
  { id: 'mobilitaet', name: 'Unterwegs', icon: 'auto', art: 'aus', budget: null },
  { id: 'essen', name: 'Essen gehen', icon: 'besteck', art: 'aus', budget: null },
  { id: 'freizeit', name: 'Freizeit', icon: 'karte', art: 'aus', budget: null },
  { id: 'gesundheit', name: 'Gesundheit', icon: 'herz', art: 'aus', budget: null },
  { id: 'kleidung', name: 'Kleidung', icon: 'hemd', art: 'aus', budget: null },
  { id: 'vertraege', name: 'Verträge und Abos', icon: 'vertrag', art: 'aus', budget: null },
  { id: 'geschenke', name: 'Geschenke', icon: 'geschenk', art: 'aus', budget: null },
  { id: SONSTIGES.aus, name: 'Sonstiges', icon: 'punkte', art: 'aus', budget: null },
  { id: 'gehalt', name: 'Gehalt', icon: 'geld', art: 'ein', budget: null },
  { id: SONSTIGES.ein, name: 'Sonstige Einnahmen', icon: 'punkte', art: 'ein', budget: null },
];

const MAX_CENT = 9_999_999_999;

/** Aus Backup oder Konto: Unlesbares fällt weg, die Auffangbecken sind immer da. */
export function leseKategorien(roh: unknown): Kategorie[] {
  const out: Kategorie[] = [];
  for (const x of Array.isArray(roh) ? (roh as Record<string, unknown>[]) : []) {
    if (!x || typeof x.id !== 'string' || typeof x.name !== 'string' || !x.name.trim() || out.some((k) => k.id === x.id)) continue;
    const budget = typeof x.budget === 'number' && Number.isInteger(x.budget) && x.budget > 0 && x.budget <= MAX_CENT ? x.budget : null;
    out.push({ id: x.id, name: x.name, icon: typeof x.icon === 'string' ? x.icon : 'punkte', art: x.art === 'ein' ? 'ein' : 'aus', budget });
  }
  if (out.length === 0) return KATEGORIEN_VORGABE;
  for (const art of ['aus', 'ein'] as const) {
    if (!out.some((k) => k.id === SONSTIGES[art])) out.push(KATEGORIEN_VORGABE.find((k) => k.id === SONSTIGES[art])!);
  }
  return out;
}

export function kategorieVon(kategorien: readonly Kategorie[], b: Pick<Buchung, 'kategorie' | 'art'>): Kategorie {
  return kategorien.find((k) => k.id === b.kategorie && k.art === b.art) ?? kategorien.find((k) => k.id === SONSTIGES[b.art]) ?? KATEGORIEN_VORGABE.find((k) => k.id === SONSTIGES[b.art])!;
}

// ——— Beträge ———

/** „1.234,50 €“. `kurz` lässt glatte Cent weg — für Fließtext, nicht für Spalten. */
export function euro(cent: number, kurz = false): string {
  const c = Math.abs(Math.round(cent));
  const ganze = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  const rest = c % 100;
  return `${cent < 0 ? '−' : ''}${ganze}${kurz && rest === 0 ? '' : `,${String(rest).padStart(2, '0')}`} €`;
}

/** Mit Richtung: „−12,50 €“, „+2.000,00 €“. */
export const mitVorzeichen = (cent: number, art: Buchung['art'], kurz = false): string => (art === 'ein' ? `+${euro(cent, kurz)}` : euro(-cent, kurz));

/** Fürs Eingabefeld: „12,50“, „800“. */
export const betragFeld = (cent: number): string => euro(cent, true).replace(' €', '').replace(/\./g, '');

/** „12,50“, „1.234,5 €“, „12.90“, „800,-“ → Cent. null = kein Betrag über null. */
export function leseBetrag(text: string): number | null {
  const t = text.replace(/€|eur(?:o)?/gi, '').replace(/[\s\u00a0']/g, '').replace(/[,.][-–]+$/, '');
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{0,2}))?$/.exec(t) ?? /^(\d+)\.(\d{0,2})$/.exec(t);
  if (!m) return null;
  const cent = Number(m[1].replace(/\./g, '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return cent > 0 && cent <= MAX_CENT ? cent : null;
}

// ——— Die einzelnen Male ———

export type Vorkommen = {
  buchung: Buchung;
  /** Der Tag, an dem sie zählt. */
  tag: string;
  /** Der Tag nach der Regel (siehe `Buchung.datum`). */
  soll: string;
  betrag: number;
};

/** Alle Male zwischen zwei Tagen, einschließlich. */
export function vorkommen(b: Buchung, von: string, bis: string): Vorkommen[] {
  const out: Vorkommen[] = [];
  const ende = b.bis && b.bis < bis ? b.bis : bis;
  // Die Grenze schützt nur vor einer Regel, die nicht vorankommt.
  for (let soll = b.datum, i = 0; i < 40_000; i += 1) {
    const tag = echterTag(soll);
    if (tag > ende && b.rrule) break;
    const betrag = b.rrule ? b.ausnahmen[tag] : undefined;
    if (tag >= von && tag <= bis && betrag !== null) out.push({ buchung: b, tag, soll, betrag: betrag ?? b.betrag });
    if (!b.rrule) break;
    const weiter = naechsterSollTag(soll, b.rrule);
    if (echterTag(weiter) <= tag) break;
    soll = weiter;
  }
  return out;
}

/** Aus allen Buchungen, das Neueste zuerst. */
export function alleVorkommen(buchungen: readonly Buchung[], von: string, bis: string): Vorkommen[] {
  return buchungen
    .filter((b) => b.deletedAt === null)
    .flatMap((b) => vorkommen(b, von, bis))
    .sort((a, b) => (a.tag !== b.tag ? (a.tag < b.tag ? 1 : -1) : a.buchung.createdAt < b.buchung.createdAt ? 1 : -1));
}

/** Das nächste Mal ab einem Tag. Auch „alle 100 Jahre“ hört irgendwann auf. */
export function naechstesMal(b: Buchung, ab: string): Vorkommen | null {
  const jahre = b.rrule ? [1, 5, 40] : [0];
  if (!b.rrule) return echterTag(b.datum) >= ab ? { buchung: b, tag: echterTag(b.datum), soll: b.datum, betrag: b.betrag } : null;
  const start = echterTag(b.datum) > ab ? echterTag(b.datum) : ab;
  for (const j of jahre) {
    const [erstes] = vorkommen(b, ab, addMonths(start, j * 12));
    if (erstes) return erstes;
  }
  return null;
}

/** Das eine Mal, das für die Buchung steht: das nächste — und ist sie vorbei, das letzte. */
export const einMal = (b: Buchung, today: string): Vorkommen | null =>
  naechstesMal(b, today) ?? vorkommen(b, b.datum, today).reduce<Vorkommen | null>((l, v) => (l && l.tag > v.tag ? l : v), null);

export const monatVon = (tag: string): { von: string; bis: string } => {
  const d = parseDateStr(tag);
  return { von: `${tag.slice(0, 8)}01`, bis: toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0)) };
};
export const jahrVon = (tag: string): { von: string; bis: string } => ({ von: `${tag.slice(0, 4)}-01-01`, bis: `${tag.slice(0, 4)}-12-31` });

export type Bilanz = { ein: number; aus: number; rest: number };
export function bilanz(alle: readonly Vorkommen[]): Bilanz {
  let ein = 0;
  let aus = 0;
  for (const v of alle) {
    if (v.buchung.art === 'ein') ein += v.betrag;
    else aus += v.betrag;
  }
  return { ein, aus, rest: ein - aus };
}

/** Summen je Kategorie, die größte zuerst. Kategorien mit Budget stehen auch
 *  leer da — sonst sähe man nicht, was noch übrig ist. */
export function jeKategorie(alle: readonly Vorkommen[], kategorien: readonly Kategorie[], art: Buchung['art'], mitBudget = false): { kategorie: Kategorie; summe: number }[] {
  const summen = new Map<string, { kategorie: Kategorie; summe: number }>();
  if (mitBudget) for (const k of kategorien) if (k.art === art && k.budget) summen.set(k.id, { kategorie: k, summe: 0 });
  for (const v of alle) {
    if (v.buchung.art !== art) continue;
    const k = kategorieVon(kategorien, v.buchung);
    const da = summen.get(k.id) ?? { kategorie: k, summe: 0 };
    da.summe += v.betrag;
    summen.set(k.id, da);
  }
  return [...summen.values()].sort((a, b) => b.summe - a.summe || a.kategorie.name.localeCompare(b.kategorie.name, 'de'));
}

// ——— Ein Mal einer Serie ändern ———

export type BuchungFelder = Omit<Buchung, 'id' | 'createdAt' | 'deletedAt' | 'ausnahmen'>;

/** Nur dieses Mal: anderer Betrag, oder null = entfällt. */
export function nurDiesesMal(b: Buchung, tag: string, betrag: number | null): Pick<Buchung, 'ausnahmen'> {
  const { [tag]: _alt, ...rest } = b.ausnahmen;
  return { ausnahmen: betrag === b.betrag ? rest : { ...rest, [tag]: betrag } };
}

const istErstes = (b: Buchung, tag: string) => vorkommen(b, echterTag(b.datum), addDays(tag, -1)).length === 0;

/**
 * Ab diesem Mal anders. Was davor war, bleibt, wie es war: die alte Serie endet am
 * Vortag, eine neue beginnt. Ist es das erste Mal, ändert sich der Eintrag selbst.
 */
export function abDiesemMal(b: Buchung, v: Pick<Vorkommen, 'tag' | 'soll'>, felder: BuchungFelder): { patch: Partial<Buchung>; neu: NeueBuchung | null } {
  // Unverändert gelassen, behält das Datum seinen Soll-Tag („am 31.“).
  const datum = felder.datum === v.tag ? v.soll : felder.datum;
  const gleicherTakt = felder.rrule === b.rrule && datum === v.soll;
  const spaeter = gleicherTakt ? Object.fromEntries(Object.entries(b.ausnahmen).filter(([t]) => t > v.tag)) : {};
  if (istErstes(b, v.tag)) return { patch: { ...felder, datum, ausnahmen: spaeter }, neu: null };
  const frueher = Object.fromEntries(Object.entries(b.ausnahmen).filter(([t]) => t < v.tag));
  return { patch: { bis: addDays(v.tag, -1), ausnahmen: frueher }, neu: { ...felder, datum, ausnahmen: spaeter } };
}

/** Ab diesem Mal beenden. null = davor war nichts, der Eintrag kann ganz weg. */
export function endetVor(b: Buchung, tag: string): Partial<Buchung> | null {
  if (istErstes(b, tag)) return null;
  return { bis: addDays(tag, -1), ausnahmen: Object.fromEntries(Object.entries(b.ausnahmen).filter(([t]) => t < tag)) };
}

/** Alle Male, auch die vergangenen. Ändert sich der Takt, passen die Ausnahmen nicht mehr. */
export function alleMale(b: Buchung, felder: BuchungFelder): Partial<Buchung> {
  const datum = felder.datum === echterTag(b.datum) ? b.datum : felder.datum;
  return { ...felder, datum, ...(felder.rrule === b.rrule && datum === b.datum ? {} : { ausnahmen: {} }) };
}

/** Belege hängen wie die Fotos eines Termins an einer Kennung. */
const BELEG = 'buchung:';
export const belegeVon = (buchungId: string): string => BELEG + buchungId;
export const istBeleg = (eventId: string): boolean => eventId.startsWith(BELEG);

// ——— Kategorie erraten ———

/** „…“ steht für beliebige Buchstaben. Kein `\b`: davor und danach stünde ein
 *  Umlaut für „kein Buchstabe“, und „ÖBB“ fände nie etwas. */
const STICHWORTE: Record<string, string> = {
  lebensmittel: 'billa|spar|hofer|lidl|penny|mpreis|unimarkt|interspar|merkur|rewe|edeka|aldi|supermarkt|lebensmittel|bäcker…|baecker…|fleischer…|metzger…|bauernmarkt|einkauf|einkäufe|dm|bipa|müller|drogerie',
  wohnen: 'miete|strom|gas|heizung|betriebskosten|wasser|möbel|ikea|obi|hornbach|bauhaus|baumarkt|hagebau|reparatur|haushaltsversicherung',
  mobilitaet: 'tanken|benzin|diesel|öbb|bahn|zug|ticket|klimaticket|taxi|uber|bolt|parken|parkschein|garage|vignette|maut|asfinag|omv|shell|bp|eni|jet|werkstatt|service|autoversicherung|kfz|flug|bus',
  essen: 'restaurant|kaffee|café|cafe|kaffeehaus|mittagessen|abendessen|frühstück|pizza…|sushi|burger|mcdonald…|kebab|gasthaus|wirt|bar|bier|lieferando|foodora|mjam|wolt|eis|essen',
  freizeit: 'kino|konzert|theater|museum|buch|bücher|spiel|therme|skipass|lift|urlaub|hotel|airbnb|booking|sport|fitness…|kletter…|verein|eintritt',
  gesundheit: 'apotheke|arzt|ärztin|zahnarzt|therapie|physio…|massage|brille|optiker|medikament…|rezeptgebühr|friseur…',
  kleidung: 'kleidung|schuhe|h&m|zara|zalando|peek|about you|jacke|hose|hemd|kleid',
  vertraege: 'netflix|spotify|disney…|amazon prime|abo|handy|handyrechnung|internet|a1|magenta|drei|hot|orf|versicherung|icloud|google one|zeitung|mitgliedsbeitrag|kreditrate|leasing…',
  geschenke: 'geschenk…|blumen|gutschein|spende…',
  gehalt: 'gehalt|lohn|gehaltszahlung|pension|weihnachtsgeld|urlaubsgeld',
};
const trifftWort = (liste: string, titel: string) => new RegExp(`(?<![\\p{L}\\d])(?:${liste.replace(/…/g, '\\p{L}*')})(?![\\p{L}\\d])`, 'iu').test(titel);

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Wie beim letzten Mal unter diesem Namen, sonst nach Stichworten. */
export function kategorieVorschlag(titel: string, art: Buchung['art'], buchungen: readonly Buchung[], kategorien: readonly Kategorie[]): string {
  const t = norm(titel);
  const gibts = (id: string) => kategorien.some((k) => k.id === id && k.art === art);
  if (t) {
    const fruehere = buchungen.filter((b) => b.art === art && gibts(b.kategorie)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    const gleich = fruehere.find((b) => norm(b.titel) === t) ?? fruehere.find((b) => norm(b.titel).split(' ')[0] === t.split(' ')[0] && t.split(' ')[0].length > 2);
    if (gleich) return gleich.kategorie;
    // Eine eigene Kategorie, deren Name im Titel steht, zählt vor den Stichworten.
    const name = kategorien.find((k) => k.art === art && ` ${t} `.includes(` ${norm(k.name)} `));
    if (name) return name.id;
    for (const [id, liste] of Object.entries(STICHWORTE)) if (gibts(id) && trifftWort(liste, titel)) return id;
  }
  return SONSTIGES[art];
}

// ——— Aus einer Zeile Text ———

export type GeleseneBuchung = { betrag: number; art: Buchung['art']; titel: string; datum: string; rrule: Rrule | null };

const ZAHL = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[,.]\d{1,2})?`;
const WAEHRUNG = String.raw`€|eur(?:o)?(?![\p{L}])`;
/** Mit Währung davor oder danach, oder ein Betrag mit genau zwei Kommastellen. */
const BETRAG = new RegExp(String.raw`(?<![\p{L}\d.,:/-])([+−-])?\s?(?:(?:${WAEHRUNG})\s?(${ZAHL})(?:,[-–])?|(${ZAHL})(?:,[-–])?\s?(?:${WAEHRUNG})|(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2}))(?![\p{L}\d]|[,.:]\d)`, 'giu');
/** „1,50 m Kabel“ ist eine Länge. */
const MASS = /^\s*(kg|g|dag|l|ml|cl|km|m|cm|mm|m²|qm|h|std|stunden|min|minuten|uhr|x|stk|stück|prozent|%|°|grad|kwh|watt|zoll|gb|tb)(?![\p{L}])/iu;
const EINNAHME = /\b(gehalt|lohn|einnahmen?|rückerstattung|erstattung|gutschrift|honorar|zinsen|pension|familienbeihilfe|weihnachtsgeld|urlaubsgeld|verkauft|bekommen|erhalten|zurückbekommen)\b/iu;
// Ein Verb am Ende oder vorn ist etwas, das noch zu tun ist. Bewusst eine Liste
// statt „endet auf -en“: „12 € essen“ und „50 € tanken“ sind Ausgaben.
const TUN = 'zahlen|bezahlen|überweisen|kaufen|besorgen|holen|abholen|abheben|zurückzahlen|einzahlen|anzahlen|nachzahlen|zurückgeben|geben|schicken|mitnehmen|mitbringen|kündigen|vergleichen|prüfen|überprüfen|klären|fragen|nachfragen|ansparen|sparen|zurücklegen|verlangen|einfordern|beantragen|leihen|ausleihen|borgen|wechseln|bestellen|buchen|organisieren|erinnern|eintragen|einreichen|abgeben|umtauschen|zurückschicken|sammeln|einsammeln|aufteilen';
const TUN_ENDE = new RegExp(`(?<![\\p{L}])(${TUN})\\s*[.!]?$`, 'iu');
const TUN_ANFANG = /^\s*(?:bitte\s+)?(zahle?|bezahle?|überweise?|kaufe?|besorge?|hole?|bestelle?|buche|gib|schicke?|frage?|kläre?|prüfe?|kündige?|erinnere?|vergiss|spare?)(?![\p{L}])/iu;
const WOCHENTAGE = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];

/** Der eine Betrag in einem Text; bei mehreren weiß man nicht, welcher gemeint ist. */
export function betragIn(text: string): { cent: number; vorzeichen: string; mitWaehrung: boolean; ohne: string } | null {
  const alle = [...text.matchAll(BETRAG)].filter((m) => m[2] ?? m[3] ?? !MASS.test(text.slice(m.index + m[0].length)));
  if (alle.length !== 1) return null;
  const [m] = alle;
  const cent = leseBetrag(m[2] ?? m[3] ?? m[4]);
  if (cent === null) return null;
  return { cent, vorzeichen: m[1] ?? '', mitWaehrung: m[4] === undefined, ohne: `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim() };
}

/** Vergangenes kennt der Aufgaben-Parser nicht — dort wäre es sinnlos. */
function rueckblick(text: string, today: string): { datum: string | null; rest: string } {
  let datum: string | null = null;
  const rest = text
    .replace(/(?<![\p{L}])(vorgestern|gestern)(?![\p{L}])/iu, (w) => {
      datum = addDays(today, w.toLowerCase() === 'gestern' ? -1 : -2);
      return ' ';
    })
    .replace(new RegExp(`(?<![\\p{L}])(?:am\\s+)?(?:letzten|vergangenen)\\s+(${WOCHENTAGE.join('|')})(?![\\p{L}])`, 'iu'), (_w, t: string) => {
      const zurueck = (parseDateStr(today).getDay() - WOCHENTAGE.indexOf(t.toLowerCase()) + 7) % 7 || 7;
      datum = addDays(today, -zurueck);
      return ' ';
    });
  return { datum, rest };
}

/**
 * Ist diese Zeile eine Ausgabe oder Einnahme? „12,50 Billa“, „50 € Tanken gestern“,
 * „+2000 € Gehalt“, „800 € Miete jeden Monat am 1.“. Im Zweifel null: eine Aufgabe,
 * die im Haushaltsbuch verschwindet, wäre ärgerlicher als der eine Tipp mehr.
 */
export function parseBuchung(text: string, today: string): GeleseneBuchung | null {
  const roh = text.trim();
  if (!roh || roh.includes('\n') || roh.length > WURF_LAENGE) return null;
  const b = betragIn(roh);
  if (!b) return null;
  const weg = routeInput(roh, today, true);
  if (weg.ziel === 'assistent' && weg.grund !== 'kein-titel') return null;
  if (TUN_ANFANG.test(roh) || TUN_ENDE.test(roh) || /(?<![\p{L}])bis(?![\p{L}])/iu.test(b.ohne)) return null;

  const { datum: frueher, rest } = rueckblick(b.ohne, today);
  const p = parseQuickAdd(rest, today);
  if (p.dueTime || p.evening || (p.rrule && isAfterCompletionRule(p.rrule)) || TUN_ENDE.test(p.title)) return null;
  // Ein Tag ohne Jahr meint hier den letzten, nicht den nächsten: am 29. Dezember
  // ist „am 3.12.“ vor vier Wochen.
  const mitJahr = /\d{1,2}\.\d{1,2}\.\d{2,4}/.test(rest);
  const datum = frueher ?? (p.dueDate && !p.rrule && !mitJahr && p.dueDate > addDays(today, 183) ? addMonths(p.dueDate, -12) : (p.dueDate ?? today));

  const art = b.vorzeichen === '+' || EINNAHME.test(roh) ? 'ein' : 'aus';
  const titel = p.title
    .replace(/(?<![\p{L}])(ausgegeben|bezahlt|gezahlt|gekauft|bekommen|erhalten)(?![\p{L}])/giu, ' ')
    .replace(/^\s*(?:ich\s+)?(?:hab(?:e)?\s+)?(?:für|bei|beim|im|an|von|vom|um)\s+/iu, '')
    .replace(/\s+(?:für|bei|beim|im|an|von|vom|um)\s*$/iu, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:;–-]+|[\s,:;–-]+$/g, '');
  // Nur eine Zahl ohne alles: das kann auch etwas anderes sein.
  if (!titel && !b.mitWaehrung) return null;
  return { betrag: b.cent, art, titel: titel || (art === 'ein' ? 'Einnahme' : 'Ausgabe'), datum, rrule: p.rrule };
}

/** Im Haushaltsbuch selbst braucht es kein €: „Billa 12“, „12 Billa“. */
export function parseImHaushalt(text: string, today: string): GeleseneBuchung | null {
  const gelesen = parseBuchung(text, today);
  if (gelesen || /€|eur/i.test(text)) return gelesen;
  const mitEuro = text.trim().replace(/^([+−-]?\d+(?:[.,]\d{1,2})?)(?=\s+\p{L})|(?<=\p{L}\s+)(\d+(?:[.,]\d{1,2})?)$/u, '$& €');
  return mitEuro === text.trim() ? null : parseBuchung(mitEuro, today);
}

// ——— Ausgeben ———

/** „Monatlich, zuletzt am 31.12.“ */
export function serienText(b: Buchung, today: string): string {
  if (!b.rrule) return '';
  return `${rruleLabel(b.rrule)}${b.bis ? `, bis ${formatDatum(b.bis, today)}` : ''}`;
}

/** Für Excel und Numbers auf Deutsch: Strichpunkt, Dezimalkomma, UTF-8 mit Marke. */
export function alsCsv(alle: readonly Vorkommen[], name: { kategorie: (b: Buchung) => string; person: (id: string) => string | undefined; liste: (id: string) => string | undefined }): string {
  const feld = (s: string) => {
    // Beginnt ein Text mit einem Rechenzeichen, hielte Excel ihn für eine Formel.
    const t = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const zeilen = alle.map((v) => {
    const b = v.buchung;
    const cent = b.art === 'ein' ? v.betrag : -v.betrag;
    return [
      v.tag.split('-').reverse().join('.'),
      feld(b.titel),
      feld(name.kategorie(b)),
      `${cent < 0 ? '-' : ''}${Math.floor(Math.abs(cent) / 100)},${String(Math.abs(cent) % 100).padStart(2, '0')}`,
      feld((b.personId && name.person(b.personId)) || ''),
      feld((b.listId && name.liste(b.listId)) || ''),
      feld(b.notiz ?? ''),
    ].join(';');
  });
  return `\uFEFF${['Datum;Titel;Kategorie;Betrag;Person;Projekt;Notiz', ...zeilen].join('\r\n')}\r\n`;
}
