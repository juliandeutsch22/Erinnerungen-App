// vergangenes.ts — was mit einer Person schon war: Termine und Aufgaben in einem
// Verlauf, das Neueste zuerst.
import type { Task } from '@/data/types';
import { eventDays, naechsteVorkommen, type SpanLike } from '@/lib/calendarLogic';
import { toDateStr } from '@/lib/dates';
import { MONATE } from '@/lib/journalLogic';
import { isExpired } from '@/lib/taskLogic';

type TerminLike = SpanLike & { id: string; key: string };
/** `am` = Tag, unter dem es steht (YYYY-MM-DD). */
export type Vergangen<T> = { art: 'termin'; key: string; am: string; termin: T } | { art: 'aufgabe'; key: string; am: string; aufgabe: Task };

/** Der letzte Tag eines Termins liegt vor heute. Bis Mitternacht gehört er zum Tag. */
export const istVorbei = (e: SpanLike, today: string): boolean => eventDays(e).at(-1)! < today;

/** Kommendes, je Serie das nächste Mal. */
export const kommendeTermine = <T extends TerminLike>(termine: T[], today: string): T[] =>
  naechsteVorkommen(termine, today).filter((e) => !istVorbei(e, today));

/** Erledigtes und Verfallenes samt vergangenen Terminen. Von einer Serie steht das
 *  letzte Mal da: jede Woche einzeln füllte sonst alles. */
export function vergangenes<T extends TerminLike>(termine: T[], aufgaben: Task[], today: string): Vergangen<T>[] {
  const serien = new Map<string, T>();
  for (const e of termine) {
    const da = serien.get(e.id);
    if (istVorbei(e, today) && (!da || e.start > da.start)) serien.set(e.id, e);
  }
  const alles = [
    ...[...serien.values()].map((termin) => ({ art: 'termin' as const, key: termin.key, am: toDateStr(termin.start), zeit: termin.start.getTime(), termin })),
    ...aufgaben.flatMap((aufgabe) => {
      const wann = aufgabe.completedAt ? new Date(aufgabe.completedAt) : isExpired(aufgabe, today) ? new Date(`${aufgabe.expiresOn}T12:00`) : null;
      return wann ? [{ art: 'aufgabe' as const, key: aufgabe.id, am: toDateStr(wann), zeit: wann.getTime(), aufgabe }] : [];
    }),
  ];
  return alles.sort((a, b) => b.zeit - a.zeit).map(({ zeit: _zeit, ...x }) => x);
}

/** Nach Monaten; das Jahr steht nur da, wo es nicht das laufende ist. */
export function nachMonat<X extends { am: string }>(eintraege: X[], today: string): { key: string; label: string; eintraege: X[] }[] {
  const out: { key: string; label: string; eintraege: X[] }[] = [];
  for (const e of eintraege) {
    const key = e.am.slice(0, 7);
    if (out.at(-1)?.key !== key) {
      const monat = MONATE[Number(key.slice(5)) - 1];
      out.push({ key, label: key.slice(0, 4) === today.slice(0, 4) ? monat : `${monat} ${key.slice(0, 4)}`, eintraege: [] });
    }
    out.at(-1)!.eintraege.push(e);
  }
  return out;
}
