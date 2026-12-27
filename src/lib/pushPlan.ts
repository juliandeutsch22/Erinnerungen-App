// pushPlan.ts — sagt dem Server, was wann zu melden ist.
//
// Den Plan macht die App, nicht der Server: nur sie kennt die Zeitzone und die
// Regeln (Wiederholung, Wartendes, Verfallenes). Der Server schickt ihn ab,
// auch wenn sie längst geschlossen ist.
import { getTaskRepository } from '@/data/index';
import { alle } from '@/data/web/idb';
import { supabase } from '@/data/web/server';
import { planBauen, type Schlummer } from '@/lib/webMitteilungen';
import { useSettings } from '@/theme/settings.store';

let faellig = true; // nach jedem Start einmal: der Plan reicht nur 60 Tage voraus

export const planVormerken = (): void => {
  faellig = true;
};

/** Läuft am Ende jeder Abgleich-Runde — also nie mit veraltetem Bestand. */
export async function planSenden(): Promise<void> {
  if (!faellig || !supabase) return;
  faellig = false;
  try {
    const plan = planBauen(await getTaskRepository().getAll(), await alle<Schlummer>('schlummer'), useSettings.getState(), new Date());
    const { error } = await supabase.rpc('plan_setzen', {
      p_plan: plan.slice(0, 1000).map(({ tag, at, ...inhalt }) => ({ tag, faellig: new Date(at).toISOString(), inhalt })),
    });
    if (error) throw new Error(error.message);
  } catch (e) {
    faellig = true;
    throw e;
  }
}
