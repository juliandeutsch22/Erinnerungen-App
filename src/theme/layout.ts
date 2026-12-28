// layout.ts — Maße, die mehrere Bauteile teilen. Fußinsel und Eingabezeile
// schweben über dem Inhalt; wie viel Fußraum das braucht, rechnet `useFussraum`.
import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Spacing } from '@/theme/theme.tokens';

/** Höhe der Fußinsel (ohne Abstand zum Rand). */
export const TAB_BAR_HEIGHT = 62;
/** Eingabezeile plus Luft für die Chip-Reihe darüber. */
export const QUICK_ADD_CLEARANCE = 84;
/** Maximale Inhaltsbreite: hält Zeilen lesbar. */
export const MAX_CONTENT_WIDTH = 720;
/** Ab hier steht die Navigation links statt unten (wie in Senklot). */
const AB_TABLET = 760;
export const LEISTE_BREITE = 224;

/** Steht die Seitenleiste? Dann gibt es keine Fußinsel. */
export function useBreit(): boolean {
  return useWindowDimensions().width >= AB_TABLET;
}

/** Breite des Bildschirms ohne die Seitenleiste. */
export function useInhaltsbreite(): number {
  const { width } = useWindowDimensions();
  return width >= AB_TABLET ? width - LEISTE_BREITE : width;
}

/** Abstand der Schwebenden (Fußinsel, Eingabezeile) zum unteren Rand. */
export function useRandUnten(): number {
  return Math.max(useSafeAreaInsets().bottom, Spacing.md);
}

/** Wie viel unter dem Inhalt frei bleibt, damit nichts verdeckt endet. */
export function useFussraum({ insel, zeile }: { insel: boolean; zeile: boolean }): number {
  const breit = useBreit();
  return useRandUnten() + (insel && !breit ? TAB_BAR_HEIGHT + Spacing.sm : 0) + (zeile ? QUICK_ADD_CLEARANCE : 0) + Spacing.lg;
}

/** Den Fokusring am Eingabefeld zeichnet sein Rahmen, nicht der Browser. */
export const webNoOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null;

/** Web: der Bildschirm lässt sich nie seitlich verschieben, auch nicht, wenn der
 *  Browser ein Feld in den Blick rückt. `hidden` allein ließe das zu. */
export const webAbschneiden = Platform.OS === 'web' ? ({ overflow: 'clip' } as any) : null;

/** Seiten mit eigenem Rahmen (Notiz, Chat, Braindump): mittig, lesbar breit. */
export const SPALTE = { flex: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' } as const;
