// fenster.ts — Fenster, die von überall aufgehen: aus einer Aufgabe, von der Seite
// einer Person, aus dem Kalender. Sie hängen an EINER Stelle (components/Fenster),
// damit sie auch dann stehen bleiben, wenn sich das Fenster darunter schließt.
import { create } from 'zustand';

import type { Buchung, NeueBuchung, Task } from '@/data/types';

import type { Vorkommen } from './haushalt';

export type Mal = Pick<Vorkommen, 'tag' | 'soll' | 'betrag'>;
export type OffenesFenster =
  | { art: 'buchung'; buchung: Buchung; mal: Mal; umfang?: 'mal' | 'ab' }
  | { art: 'neu'; vorgabe: Partial<NeueBuchung>; onAngelegt?: () => void }
  | { art: 'termin'; task: Task };

export const useFenster = create<{ offen: OffenesFenster | null; n: number }>(() => ({ offen: null, n: 0 }));

const oeffne = (offen: OffenesFenster) => useFenster.setState((s) => ({ offen, n: s.n + 1 }));

/** Ein Mal ansehen und ändern. Bei Serien fragt das Fenster, wofür die Änderung gilt. */
export const oeffneBuchung = (v: Vorkommen, umfang?: 'mal' | 'ab') => oeffne({ art: 'buchung', buchung: v.buchung, mal: v, umfang });
export const neueBuchung = (vorgabe: Partial<NeueBuchung> = {}, onAngelegt?: () => void) => oeffne({ art: 'neu', vorgabe, onAngelegt });
export const alsTermin = (task: Task) => oeffne({ art: 'termin', task });
export const fensterZu = () => useFenster.setState({ offen: null });
