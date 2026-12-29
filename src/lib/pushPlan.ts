// pushPlan.ts — sagt dem Server, was wann zu melden ist.
//
// Den Plan macht die App, nicht der Server: nur sie kennt die Zeitzone und die
// Regeln (Wiederholung, Wartendes, Verfallenes). Der Server schickt ihn ab,
// auch wenn sie längst geschlossen ist.
import { getTaskRepository } from '@/data/index';
import { alle } from '@/data/web/idb';
import { gleich } from '@/data/web/zusammenfuehren';
import { rufen, server } from '@/data/web/server';
import { termineZumErinnern } from '@/lib/terminePlan';
import { PLAN_TAGE, planBauen, type Schlummer } from '@/lib/webMitteilungen';
import { useSettings } from '@/theme/settings.store';

let faellig = true; // nach jedem Start einmal: der Plan reicht nur 60 Tage voraus

let anstoss: (() => void) | null = null;
/** Der Abgleich hängt sich hier ein. Aufgaben stoßen ihn selbst an; ein Termin aus
 *  dem iPhone-Kalender oder eine andere Vorgabe täte es nicht. */
export const beiNeuemPlan = (tun: (() => void) | null): void => {
  anstoss = tun;
};

export const planVormerken = (): void => {
  faellig = true;
  anstoss?.();
};

type Eintrag = { tag: string; faellig: string; inhalt: object };
/** Was der Server zuletzt bekam. Beinahe jede Änderung merkt den Plan vor, die
 *  wenigsten ändern ihn. Nur kurz gemerkt: ein anderes Gerät kann inzwischen einen
 *  Plan mit älterem Kalender geschickt haben. */
let gesendet: { am: number; plan: Eintrag[] } | null = null;
const GILT_MS = 5 * 60_000;

/** Läuft am Ende jeder Abgleich-Runde — also nie mit veraltetem Bestand. */
export async function planSenden(): Promise<void> {
  if (!faellig || !server) return;
  faellig = false;
  try {
    const jetzt = new Date();
    const plan = planBauen(
      await getTaskRepository().getAll(), await alle<Schlummer>('schlummer'), useSettings.getState(), jetzt, await termineZumErinnern(jetzt, PLAN_TAGE),
    )
      .slice(0, 1000)
      .map(({ tag, at, ...inhalt }): Eintrag => ({ tag, faellig: new Date(at).toISOString(), inhalt }));
    if (gesendet && +jetzt - gesendet.am < GILT_MS && gleich(plan, gesendet.plan.filter((e) => e.faellig > jetzt.toISOString()))) return;
    await rufen('plan', { plan });
    gesendet = { am: +jetzt, plan };
  } catch (e) {
    faellig = true;
    throw e;
  }
}
