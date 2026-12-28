// useListenTon.ts — Listenfarben im aktuellen Farbsatz.
import { useCallback } from 'react';

import { LISTEN_TON } from '@/components/listMeta';
import { useScheme } from '@/theme/ThemeProvider';

/** Übersetzt eine gespeicherte Farbe für den Bildschirm. Fremde Farben — etwa die
 *  eines Kalenders am iPhone — bleiben, wie sie sind. */
export function useListenTon(): (farbe: string) => string {
  const dunkel = useScheme() === 'dark';
  return useCallback((farbe) => LISTEN_TON[farbe.toUpperCase()]?.[dunkel ? 1 : 0] ?? farbe, [dunkel]);
}
