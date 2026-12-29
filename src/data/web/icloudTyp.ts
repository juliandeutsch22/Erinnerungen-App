// icloudTyp.ts — was Bildschirme über den verbundenen iPhone-Kalender wissen. Ohne
// Bezug auf Netz und iCalendar, damit es auch der iPhone-Bau laden kann.
import { create } from 'zustand';

export type IcloudKalender = { id: string; name: string; farbe: string | null; schreibbar: boolean; marke: string | null };

export type IcloudStand = {
  /** Steht der iPhone-Kalender hier? null = noch nicht nachgesehen. */
  benutzer: string | null;
  kalender: IcloudKalender[];
  laeuft: boolean;
  /** Beim ersten Holen: wie viele Termine von wie vielen da sind. */
  fortschritt: { da: number; von: number } | null;
  /** Letzte vollständige Runde (ms), 0 = noch keine. */
  zuletzt: number;
  /** Eigene Änderungen, die noch nicht bei Apple sind. */
  offen: number;
  problem: 'netz' | 'kennwort' | null;
  /** Kalender, die sich beim letzten Mal nicht (ganz) holen ließen, mit dem Grund. */
  luecken: Record<string, string>;
};
export const LEER: IcloudStand = { benutzer: null, kalender: [], laeuft: false, fortschritt: null, zuletzt: 0, offen: 0, problem: null, luecken: {} };
export const useIcloud = create<IcloudStand>(() => LEER);

/** In welchen Kalender Neues kommt, solange niemand etwas anderes gewählt hat:
 *  „Privat“ (bei Apple der erste, `home`), sonst der erste beschreibbare. */
export function vorgabe(kalender: Pick<IcloudKalender, 'id' | 'schreibbar'>[]): string | null {
  const da = kalender.filter((k) => k.schreibbar);
  return (da.find((k) => k.id.endsWith('/home/')) ?? da[0])?.id ?? null;
}
