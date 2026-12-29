// terminErinnerung.ts — wann ein Termin sich meldet. Rein und prüfbar.
//
// Die Vorgabe steht in den Einstellungen, eine Ausnahme je Termin daneben. Beides
// reist mit dem Konto; der Termin selbst bleibt unberührt — auch einer aus dem
// iPhone- oder Google-Kalender, den Stoa nur lesen darf.
import { eventDays, eventTimeLabel } from '@/lib/calendarLogic';
import { addDays, formatDueDate, parseDateStr, toDateStr } from '@/lib/dates';
import { terminWeg } from '@/lib/terminWeg';

/**
 * Mit Uhrzeit: Minuten vor dem Beginn. Ganztägig: `Tage davor@Uhrzeit` — „30 Minuten
 * vor Mitternacht“ wäre dort sinnlos. null = keine. Die zwei Formen sind verschieden,
 * damit eine Wahl nicht still etwas anderes bedeutet, wenn der Termin die Art wechselt.
 */
export type Vorlauf = number | string | null;

export const VORLAUF_ZEIT: readonly Vorlauf[] = [null, 0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
export const VORLAUF_GANZTAGS: readonly Vorlauf[] = [null, '0@09:00', '1@18:00', '2@09:00', '7@09:00'];

const TAG = 1440;
/** So weit reicht die längste Erinnerung zurück; so weit voraus muss der Plan Termine kennen. */
export const LAENGSTER_VORLAUF_TAGE = 28;

const GANZTAGS = /^(\d{1,2})@([01]\d|2[0-3]):([0-5]\d)$/;

export function istVorlauf(w: unknown): w is Vorlauf {
  if (w === null) return true;
  if (typeof w === 'number') return Number.isInteger(w) && w >= 0 && w <= LAENGSTER_VORLAUF_TAGE * TAG;
  const m = typeof w === 'string' ? GANZTAGS.exec(w) : null;
  return m !== null && Number(m[1]) <= LAENGSTER_VORLAUF_TAGE;
}

export const passtZu = (w: Vorlauf, ganztags: boolean): boolean => w === null || (typeof w === 'string') === ganztags;

/** Was die Vorgabe und die Ausnahmen über einen Termin wissen müssen. */
export type Erinnerbar = { id: string; calendarId: string; allDay: boolean; klingeltSelbst?: boolean };
export type ErinnerungsWahl = {
  terminVorgabe: Vorlauf;
  terminVorgabeGanztags: Vorlauf;
  /** Kalender, deren Termine sich nur melden, wenn man es am Termin so wählt. */
  terminStill: string[];
  terminErinnerungen: Record<string, Vorlauf>;
};
export const ERINNERUNG_VORGABE: ErinnerungsWahl = {
  terminVorgabe: 30,
  terminVorgabeGanztags: '0@09:00',
  terminStill: [],
  terminErinnerungen: {},
};

/** Was ohne Ausnahme gilt. Erinnert schon das iPhone, schweigt Stoa — sonst käme
 *  alles doppelt. */
export function vorgabeFuer(e: Erinnerbar, w: ErinnerungsWahl): Vorlauf {
  if (e.klingeltSelbst || w.terminStill.includes(e.calendarId)) return null;
  const v = e.allDay ? w.terminVorgabeGanztags : w.terminVorgabe;
  return passtZu(v, e.allDay) ? v : null;
}

export function vorlaufFuer(e: Erinnerbar, w: ErinnerungsWahl): Vorlauf {
  const eigen: Vorlauf | undefined = w.terminErinnerungen[e.id];
  return eigen !== undefined && passtZu(eigen, e.allDay) ? eigen : vorgabeFuer(e, w);
}

/** Der Zeitpunkt, auf den es klingelt. Ganze Tage nach dem Kalender gerechnet:
 *  über die Zeitumstellung hinweg bliebe aus 9 Uhr sonst 8 Uhr. */
export function zeitpunkt(e: { allDay: boolean; start: Date }, v: Vorlauf): Date | null {
  if (v === null || !passtZu(v, e.allDay)) return null;
  if (typeof v === 'string') {
    const m = GANZTAGS.exec(v);
    if (!m) return null;
    const d = parseDateStr(addDays(toDateStr(e.start), -Number(m[1])));
    d.setHours(Number(m[2]), Number(m[3]), 0, 0);
    return d;
  }
  if (v % TAG !== 0) return new Date(e.start.getTime() - v * 60_000);
  const d = new Date(e.start);
  d.setDate(d.getDate() - v / TAG);
  return d;
}

const menge = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`;

export function vorlaufText(v: Vorlauf): string {
  if (v === null) return 'Keine';
  if (typeof v === 'string') {
    const m = GANZTAGS.exec(v);
    if (!m) return 'Keine';
    const tage = Number(m[1]);
    const uhr = `${Number(m[2])}${m[3] === '00' ? '' : `:${m[3]}`} Uhr`;
    if (tage === 0) return `Am Tag, ${uhr}`;
    if (tage === 1) return `Am Vortag, ${uhr}`;
    return tage % 7 === 0 ? `${menge(tage / 7, 'Woche', 'Wochen')} vorher` : `${tage} Tage vorher`;
  }
  if (v === 0) return 'Zum Beginn';
  if (v % (7 * TAG) === 0) return `${menge(v / (7 * TAG), 'Woche', 'Wochen')} vorher`;
  if (v % TAG === 0) return `${menge(v / TAG, 'Tag', 'Tage')} vorher`;
  if (v % 60 === 0) return `${v / 60} Std. vorher`;
  return `${v} Min. vorher`;
}

/** Die Auswahl, samt einem Wert, der nicht darin steht (vom Assistenten etwa). */
export function auswahlMit(v: Vorlauf, ganztags: boolean): Vorlauf[] {
  const liste = ganztags ? VORLAUF_GANZTAGS : VORLAUF_ZEIT;
  if (liste.includes(v) || !passtZu(v, ganztags)) return [...liste];
  const wann = (x: Vorlauf) => zeitpunkt({ allDay: ganztags, start: new Date(2026, 5, 15, 12) }, x)?.getTime() ?? Infinity;
  return [...liste, v].sort((a, b) => wann(b) - wann(a));
}

/** Der Assistent nennt immer Minuten (−1 = keine); ganztägig wird daraus die
 *  nächstliegende Wahl. */
export function ausMinuten(minuten: number, ganztags: boolean): Vorlauf {
  if (minuten < 0) return null;
  const n = Math.min(Math.round(minuten), LAENGSTER_VORLAUF_TAGE * TAG);
  if (!ganztags) return n;
  if (n < TAG) return '0@09:00';
  if (n < 2 * TAG) return '1@18:00';
  return `${Math.floor(n / TAG)}@09:00`;
}

/** So steht sie auf der Karte des Assistenten. */
export function erinnerungText(minuten: number, ganztags: boolean): string {
  const v = ausMinuten(minuten, ganztags);
  return v === null ? 'ohne Erinnerung' : `Erinnerung: ${vorlaufText(v)}`;
}

export type TerminFuerMitteilung = Erinnerbar & {
  key: string;
  title: string;
  location: string | null;
  start: Date;
  end: Date;
  /** Wohin das Antippen führt, wenn nicht zum Termin (Geburtstage). */
  url?: string;
};
export type TerminMitteilung = { at: number; tag: string; title: string; body: string; url: string };

/** Länger nimmt der Server keine Adresse an; abgeschnitten führte sie ins Leere. */
const URL_LIMIT = 300;

/** Was an Terminen nach `von` zu melden ist, zeitlich geordnet. */
export function terminMitteilungen(termine: readonly TerminFuerMitteilung[], wahl: ErinnerungsWahl, von: Date): TerminMitteilung[] {
  const out: TerminMitteilung[] = [];
  const da = new Set<string>();
  for (const e of termine) {
    const at = zeitpunkt(e, vorlaufFuer(e, wahl))?.getTime();
    if (at === undefined || at <= von.getTime()) continue;
    // Dieselbe Einladung liegt oft in zwei Kalendern — gemeldet wird sie einmal.
    const gleich = `${at} ${e.start.getTime()} ${e.title.trim().toLowerCase()}`;
    if (da.has(gleich)) continue;
    da.add(gleich);
    const tag = eventDays(e)[0];
    const wann = formatDueDate(tag, toDateStr(new Date(at)));
    const url = e.url ?? terminWeg(e.id, tag);
    out.push({
      at,
      tag: `termin-${e.key.slice(0, 240)}-${at}`,
      title: e.title,
      body: [e.allDay ? wann : `${wann}, ${eventTimeLabel(e, tag)}`, e.location?.split('\n')[0].trim()].filter(Boolean).join(' · '),
      url: url.length > URL_LIMIT ? '/kalender' : url,
    });
  }
  return out.sort((a, b) => a.at - b.at);
}
