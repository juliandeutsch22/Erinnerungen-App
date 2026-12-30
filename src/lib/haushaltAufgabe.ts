// haushaltAufgabe.ts — vom Erledigen zum Eintragen: „Stromrechnung 84,20 €“ ist nach
// dem Abhaken meist auch eine Ausgabe. Stoa bietet es an, trägt aber nichts von
// selbst ein.
import { getBuchungRepository } from '@/data/index';
import type { NeueBuchung, Task } from '@/data/types';
import { useSettings } from '@/theme/settings.store';

import { toDateStr } from './dates';
import { neueBuchung } from './fenster';
import { betragIn, parseBuchung } from './haushalt';

const NUR_VERB = /(?<![\p{L}])(be|über)?(zahlen|weisen)(?![\p{L}])/giu;

/** Was aus der Aufgabe schon hervorgeht. */
export function buchungAusAufgabe(task: Task, today: string): Partial<NeueBuchung> {
  const b = betragIn(task.title);
  const titel = (b?.ohne ?? task.title).replace(NUR_VERB, ' ').replace(/\s+/g, ' ').trim();
  return {
    betrag: b?.cent,
    art: b && parseBuchung(task.title, today)?.art === 'ein' ? 'ein' : 'aus',
    titel: titel || task.title,
    datum: today,
    personId: task.personId,
    listId: task.listId === 'default' ? null : task.listId,
    taskId: task.id,
  };
}

export const buchungZurAufgabe = (task: Task): void => neueBuchung(buchungAusAufgabe(task, toDateStr(new Date())));

/** Das Angebot nach dem Abhaken — nur mit einem Euro-Betrag im Titel und solange
 *  zu dieser Aufgabe heute noch nichts eingetragen ist. */
export async function angebotNachAbhaken(task: Task): Promise<{ label: string; run: () => void } | undefined> {
  if (!useSettings.getState().haushalt || !betragIn(task.title)?.mitWaehrung) return undefined;
  const today = toDateStr(new Date());
  const buchungen = await getBuchungRepository().getAll();
  // Bei einer Serie zählt jedes Mal für sich.
  if (buchungen.some((b) => b.taskId === task.id && b.deletedAt === null && (!task.rrule || b.rrule || b.datum === today))) return undefined;
  return { label: 'Eintragen', run: () => buchungZurAufgabe(task) };
}
