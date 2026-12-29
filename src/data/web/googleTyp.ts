// googleTyp.ts — was Bildschirme über verbundene Google-Kalender wissen. Ohne Bezug
// auf Netz und iCalendar, damit es auch der iPhone-Bau laden kann.
import { create } from 'zustand';

export type GoogleKalender = {
  id: string;
  /** Die Kennung bei Google; beim Hauptkalender die eigene E-Mail. */
  von: string;
  name: string;
  /** Letzter gelungener Abruf (ms), 0 = noch keiner. */
  zuletzt: number;
  /** So viele Termine und Serien stehen darin. */
  zahl: number;
  /** Fassung der Kopie; der Text selbst liegt daneben. null = noch keiner. */
  marke: string | null;
  problem: 'netz' | 'adresse' | 'gross' | null;
};
export const useGoogle = create<{ kalender: GoogleKalender[]; laeuft: boolean }>(() => ({ kalender: [], laeuft: false }));

/** Google schickt die Farbe nicht mit. Jeder bekommt eine eigene, der Reihe nach
 *  und nicht die von Stoas Kalender. */
const FARBEN = ['#B08A3C', '#4E8296', '#1F4467', '#7E8C5C', '#5C6B42'];
export const googleFarbe = (i: number): string => FARBEN[i % FARBEN.length];
