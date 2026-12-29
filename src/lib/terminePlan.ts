// terminePlan.ts — die Termine, die sich in nächster Zeit melden könnten.
import { getPersonRepository } from '@/data/index';
import { toDateStr } from '@/lib/dates';
import { hasCalendarPermission, listDeviceEvents } from '@/lib/deviceCalendar';
import { geburtstageZumErinnern } from '@/lib/geburtstage';
import { LAENGSTER_VORLAUF_TAGE, type TerminFuerMitteilung } from '@/lib/terminErinnerung';

/** Alles, was für Mitteilungen in den nächsten `tage` Tagen zählt: ein Termin in drei
 *  Wochen kann sich heute melden. Ausgeblendete Kalender liefern nichts. Ohne Zugriff
 *  auf den Kalender klingeln eben nur die Aufgaben. */
export async function termineZumErinnern(von: Date, tage: number): Promise<TerminFuerMitteilung[]> {
  const termine = await ausKalendern(von, tage);
  const personen = await getPersonRepository().getAll().catch(() => []);
  return [...termine, ...geburtstageZumErinnern(personen, toDateStr(von), tage + LAENGSTER_VORLAUF_TAGE, termine)];
}

async function ausKalendern(von: Date, tage: number): Promise<TerminFuerMitteilung[]> {
  try {
    if (!(await hasCalendarPermission())) return [];
    const am = (n: number) => new Date(von.getFullYear(), von.getMonth(), von.getDate() + n);
    return await listDeviceEvents(am(0), am(tage + LAENGSTER_VORLAUF_TAGE + 1));
  } catch {
    return [];
  }
}
