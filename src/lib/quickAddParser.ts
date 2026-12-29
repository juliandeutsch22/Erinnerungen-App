// quickAddParser.ts — deutscher Mini-Parser für die Quick-Add-Zeile (Fahrplan §3.4):
// „Milch morgen", „Miete am 1. jeden monat", „Anruf mo 9:00" → Datum/Uhrzeit/
// Wiederholung werden erkannt und aus dem Titel entfernt. Reine Funktion, testbar.
import type { Rrule, RruleUnit } from '@/data/types';
import { normalizeTag } from '@/data/types';
import { addDays, buildRrule, buildWeekdayRrule, parseDateStr, toDateStr } from '@/lib/dates';

export type QuickAddResult = {
  title: string;
  dueDate: string | null;
  dueTime: string | null;
  rrule: Rrule | null;
  tags: string[];
  /** „heute Abend“ ohne Uhrzeit — gehört in den Abend, nicht in den Tag. */
  evening: boolean;
};

const WEEKDAYS: Record<string, number> = {
  mo: 1, montag: 1,
  di: 2, dienstag: 2,
  mi: 3, mittwoch: 3,
  do: 4, donnerstag: 4,
  fr: 5, freitag: 5,
  sa: 6, samstag: 6,
  so: 0, sonntag: 0,
};
const WEEKDAY_LANG = 'montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag';
const WEEKDAY_ALTS = `${WEEKDAY_LANG}|mo|di|mi|do|fr|sa|so`;

const ZAHLEN: Record<string, number> = { zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, acht: 8, zehn: 10, zwölf: 12 };
const EINHEIT: Record<string, RruleUnit> = { tag: 'd', tage: 'd', woche: 'w', wochen: 'w', monat: 'm', monate: 'm', jahr: 'y', jahre: 'y' };

/** Nächstes Vorkommen des Wochentags NACH heute (heute gemeint → „heute" tippen). */
function nextWeekday(today: string, targetDow: number): string {
  const dow = parseDateStr(today).getDay();
  const delta = ((targetDow - dow + 7) % 7) || 7;
  return addDays(today, delta);
}

/** Den Tag, wenn es ihn gibt — `new Date(2026, 1, 31)` wäre still der 3. März. */
function echterTag(jahr: number, monat: number, tag: number): string | null {
  const d = new Date(jahr, monat, tag);
  return d.getDate() === tag && d.getMonth() === ((monat % 12) + 12) % 12 ? toDateStr(d) : null;
}

/** Nächstes Vorkommen von Tag/Monat ab heute. null = den Tag gibt es nicht. */
function nextDayMonth(today: string, day: number, month: number, year?: number): string | null {
  if (month < 1 || month > 12) return null;
  if (year !== undefined) return echterTag(year < 100 ? 2000 + year : year, month - 1, day);
  const jahr = parseDateStr(today).getFullYear();
  // Bis zu acht Jahre voraus: der 29. Februar kommt nur alle vier (bzw. acht).
  for (let i = 0; i <= 8; i += 1) {
    const d = echterTag(jahr + i, month - 1, day);
    if (d && d >= today) return d;
  }
  return null;
}

/** Nächstes Vorkommen eines Monatstags („am 1.") ab heute — Monate ohne 30.
 *  oder 31. werden übersprungen. */
function nextDayOfMonth(today: string, day: number): string | null {
  const t = parseDateStr(today);
  for (let i = 0; i <= 3; i += 1) {
    const d = echterTag(t.getFullYear(), t.getMonth() + i, day);
    if (d && d >= today) return d;
  }
  return null;
}

export function parseQuickAdd(input: string, today: string): QuickAddResult {
  let text = ` ${input} `; // Ränder, damit \s-basierte Muster auch am Anfang/Ende greifen
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let rrule: Rrule | null = null;
  let evening = false;
  const tags: string[] = [];

  // onMatch darf `false` zurückgeben → Treffer NICHT aus dem Titel entfernen
  // (z. B. ungültige Uhrzeit wie „25 uhr" soll stehen bleiben, nicht verschwinden).
  const strip = (re: RegExp, onMatch: (m: RegExpMatchArray) => void | boolean): void => {
    const m = text.match(re);
    if (m) {
      const keep = onMatch(m) === false;
      if (!keep) text = text.replace(re, ' ');
    }
  };

  // 0. Tags: #arbeit, #privat … (überall im Text, aus dem Titel entfernt).
  text = text.replace(/(?<=\s)#([\p{L}\d][\p{L}\d_-]*)/gu, (_full, raw: string) => {
    const tag = normalizeTag(raw);
    if (tag && !tags.includes(tag)) tags.push(tag);
    return ' ';
  });

  // 1. Wiederholung (vor Wochentag/Datum, weil „jeden montag" beides enthält).
  strip(/(?<=\s)(jeden tag|täglich)(?=[\s,.!]|$)/i, () => { rrule = 'daily'; });
  strip(/(?<=\s)(an werktagen|jeden werktag|werktags)(?=[\s,.!]|$)/i, () => { rrule = 'weekdays'; });
  // „alle 2 Wochen“, „alle drei Tage“, „jede zweite Woche“, „alle 3 Monate nach Erledigen“.
  strip(new RegExp(`(?<=\\s)alle\\s+(\\d{1,3}|${Object.keys(ZAHLEN).join('|')})\\s+(tage|wochen|monate|jahre)(\\s+nach\\s+(?:dem\\s+)?erledigen)?(?=[\\s,.!]|$)`, 'i'), (m) => {
    const n = ZAHLEN[m[1].toLowerCase()] ?? Number(m[1]);
    if (n < 1) return false;
    rrule = buildRrule(n, EINHEIT[m[2].toLowerCase()], m[3] !== undefined);
  });
  strip(/(?<=\s)jede[nsr]?\s+(zweite|dritte|vierte)[ns]?\s+(tag|woche|monat|jahr)(?=[\s,.!]|$)/i, (m) => {
    rrule = buildRrule({ zweite: 2, dritte: 3, vierte: 4 }[m[1].toLowerCase()]!, EINHEIT[m[2].toLowerCase()], false);
  });
  // „jeden Montag“, „jeden Mo und Do“, „montags“, „dienstags und freitags“. Neben
  // „alle 2 Wochen“ nennt der Wochentag nur noch den ersten Tag.
  const reihe = (ein: string) => `(${ein})((?:\\s*,\\s*(?:${ein})|\\s+und\\s+(?:${ein}))*)(?=[\\s,.!]|$)`;
  const anTagen = (m: RegExpMatchArray) => {
    const tage = [m[1], ...m[2].split(/\s*,\s*|\s+und\s+/i)].filter(Boolean).map((t) => WEEKDAYS[t.toLowerCase()] ?? WEEKDAYS[t.toLowerCase().slice(0, -1)]);
    dueDate = tage.map((t) => nextWeekday(today, t)).sort()[0];
    if (!rrule) rrule = new Set(tage).size === 1 ? 'weekly' : buildWeekdayRrule(tage);
  };
  strip(new RegExp(`(?<=\\s)jede[nm]?\\s+${reihe(WEEKDAY_ALTS)}`, 'i'), anTagen);
  strip(new RegExp(`(?<=\\s)(?:immer\\s+)?${reihe(`(?:${WEEKDAY_LANG})s`)}`, 'i'), anTagen);
  strip(/(?<=\s)(jede woche|wöchentlich)(?=[\s,.!]|$)/i, () => { rrule = 'weekly'; });
  strip(/(?<=\s)(jeden monat|monatlich)(?=[\s,.!]|$)/i, () => { rrule = 'monthly'; });
  strip(/(?<=\s)(jedes jahr|jährlich)(?=[\s,.!]|$)/i, () => { rrule = 'yearly'; });

  // 2. Explizites Datum „15.8." / „15.08.2026" / „am 15.8."
  strip(/(?<=\s)(?:am\s+)?(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?=[\s,!]|$)/i, (m) => {
    const d = nextDayMonth(today, Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined);
    if (!d) return false;
    dueDate = d;
  });

  // 2b. Nur Monatstag „am 1." (typisch mit „jeden monat").
  strip(/(?<=\s)am\s+(\d{1,2})\.(?=[\s,!]|$)/i, (m) => {
    const d = nextDayOfMonth(today, Number(m[1]));
    if (!d) return false;
    if (!dueDate) dueDate = d;
  });

  // 3a. Relative Spannen: „in 3 tagen", „in 2 wochen", „in 1 monat", „in 2 jahren".
  strip(/(?<=\s)in\s+(\d{1,2})\s+(tag(?:en)?|tage|woche(?:n)?|monat(?:en)?|jahr(?:en)?)(?=[\s,.!]|$)/i, (m) => {
    if (dueDate) return;
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit.startsWith('tag')) dueDate = addDays(today, n);
    else if (unit.startsWith('woche')) dueDate = addDays(today, n * 7);
    else {
      const t = parseDateStr(today);
      const d = new Date(t.getFullYear(), t.getMonth() + (unit.startsWith('monat') ? n : n * 12), t.getDate());
      // Monatsüberlauf (31. + 1 Monat) → letzter Tag des Zielmonats.
      if (d.getDate() !== t.getDate()) d.setDate(0);
      dueDate = toDateStr(d);
    }
  });

  // 3b. „ende des monats" / „monatsende" → letzter Tag des aktuellen Monats.
  strip(/(?<=\s)(?:am\s+)?(?:ende des monats|monatsende)(?=[\s,.!]|$)/i, () => {
    if (!dueDate) {
      const t = parseDateStr(today);
      dueDate = toDateStr(new Date(t.getFullYear(), t.getMonth() + 1, 0));
    }
  });

  // 3c. „nächste woche" → kommender Montag; „nächsten monat" → der 1.
  strip(/(?<=\s)nächste\s+woche(?=[\s,.!]|$)/i, () => {
    if (!dueDate) dueDate = nextWeekday(today, 1);
  });
  strip(/(?<=\s)nächsten?\s+monat(?=[\s,.!]|$)/i, () => {
    if (!dueDate) {
      const t = parseDateStr(today);
      dueDate = toDateStr(new Date(t.getFullYear(), t.getMonth() + 1, 1));
    }
  });

  // 3d. „(am) wochenende" → kommender Samstag.
  strip(/(?<=\s)(?:am\s+)?wochenende(?=[\s,.!]|$)/i, () => {
    if (!dueDate) dueDate = nextWeekday(today, 6);
  });

  // 2c. „heute Abend“, „Freitagabend“ — der Tag bleibt für die Schritte unten
  // stehen, nur der Abend wird herausgenommen.
  strip(new RegExp(`(?<=\\s)(heute|morgen|übermorgen|${WEEKDAY_ALTS})\\s+abends?(?=[\\s,.!]|$)`, 'i'), (m) => {
    evening = true;
    text = text.replace(m[0], m[1]);
    return false;
  });
  strip(new RegExp(`(?<=\\s)(${WEEKDAY_LANG})abend(?=[\\s,.!]|$)`, 'i'), (m) => {
    evening = true;
    text = text.replace(m[0], m[1]);
    return false;
  });

  // 3. Relativ: heute / morgen / übermorgen.
  strip(/(?<=\s)übermorgen(?=[\s,.!]|$)/i, () => { dueDate = dueDate ?? addDays(today, 2); });
  strip(/(?<=\s)morgen(?=[\s,.!]|$)/i, () => { dueDate = dueDate ?? addDays(today, 1); });
  strip(/(?<=\s)heute(?=[\s,.!]|$)/i, () => { dueDate = dueDate ?? today; });

  // 4. Wochentag („mo", „montag") → nächstes Vorkommen.
  const wochentag = (m: RegExpMatchArray) => {
    // Steht das Datum schon fest, verschwindet der Treffer trotzdem.
    if (!dueDate) dueDate = nextWeekday(today, WEEKDAYS[m[1].toLowerCase()]);
  };
  strip(new RegExp(`(?<=\\s)(?:am\\s+)?(${WEEKDAY_ALTS.replace(/\|so$/, '')})(?=[\\s,.!]|$)`, 'i'), wochentag);
  // „so“ ist meistens das Wort und nicht der Sonntag („so schnell wie möglich“).
  // Als Tag gilt es mit „am“, vor einer Uhrzeit, vor dem Abend — oder groß
  // geschrieben mitten im Satz bzw. am Ende.
  strip(/(?<=\s)am\s+(so)(?=[\s,.!]|$)/i, wochentag);
  strip(/(?<=\s)(so)(?=\s+(?:um\s+)?\d{1,2}(?::\d{2}|\.\d{2}\s*uhr|\s*uhr)|\s+um\s)/i, wochentag);
  strip(evening ? /(?<=\s)(so)(?=[\s,.!]|$)/i : /(?<=\S\s+)(So)(?=[\s,.!]|$)/, wochentag);

  // 5. Uhrzeit „9:30", „9.30 uhr", „9 uhr", „um 9 uhr".
  // Ungültige Zeiten geben `false` zurück → bleiben im Titel statt zu verschwinden.
  strip(/(?<=\s)(?:um\s+)?(\d{1,2}):(\d{2})(?:\s*uhr)?(?=[\s,.!]|$)/i, (m) => {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h >= 24 || min >= 60) return false;
    dueTime = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  });
  // Punkt-Uhrzeit „9.30 uhr", „18.00 uhr" — nur MIT „uhr" (sonst nicht von einem
  // Datum wie „15.8." unterscheidbar; Datumsmuster hat davor schon gegriffen).
  strip(/(?<=\s)(?:um\s+)?(\d{1,2})\.(\d{2})\s*uhr(?=[\s,.!]|$)/i, (m) => {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h >= 24 || min >= 60) return false;
    if (!dueTime) dueTime = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  });
  strip(/(?<=\s)(?:um\s+)?(\d{1,2})\s+uhr(?=[\s,.!]|$)/i, (m) => {
    const h = Number(m[1]);
    if (h >= 24) return false;
    if (!dueTime) dueTime = `${String(h).padStart(2, '0')}:00`;
  });

  // „heute Abend 8 Uhr“ meint 20:00. Mit Uhrzeit steht die Aufgabe auf der
  // Zeitachse; dann ist die Abend-Markierung überflüssig.
  if (evening && dueTime) {
    const h = Number((dueTime as string).slice(0, 2));
    if (h >= 1 && h < 12) dueTime = `${h + 12}${(dueTime as string).slice(2)}`;
    evening = false;
  }

  // Uhrzeit oder Wiederholung ohne Datum → heute.
  if (!dueDate && (dueTime || rrule)) dueDate = today;

  const title = text.replace(/\s+/g, ' ').replace(/\s+([,.!])/g, '$1').trim().replace(/^[,\s]+|[,\s]+$/g, '');
  return { title, dueDate, dueTime, rrule, tags, evening };
}
