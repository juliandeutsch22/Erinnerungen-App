// terminZeit.ts — ein Ende ohne Datum. Eigene Datei, weil Anlegen und Ändern
// dieselbe Regel brauchen und sich sonst gegenseitig einbinden müssten.

const STUNDE = 3_600_000;

/** Das Ende zu einem Beginn: „22:00 bis 02:00“ geht über Mitternacht. Läge es
 *  mehr als zwölf Stunden später, war es wohl ein Versehen — dann eine Stunde. */
export function endeAb(start: Date, ende: string): Date {
  const [h, m] = ende.split(':').map(Number);
  const d = new Date(start);
  d.setHours(h, m, 0, 0);
  if (d > start) return d;
  d.setDate(d.getDate() + 1);
  return d > start && d.getTime() - start.getTime() <= 12 * STUNDE ? d : new Date(start.getTime() + STUNDE);
}
