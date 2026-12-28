// uebergang.ts — weicher Wechsel einer Farbe oder Größe im Browser, als CSS-
// Übergang: er lässt sich mitten im Lauf umkehren. Am iPhone wechselt es sofort,
// dort trägt die Feder daneben die Bewegung.
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const UEBERGANG_MS = 180;

export function uebergang(eigenschaften: string, dauer = UEBERGANG_MS): ViewStyle & TextStyle {
  if (Platform.OS !== 'web') return {};
  return {
    transitionProperty: eigenschaften,
    transitionDuration: `${dauer}ms`,
    transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
  } as object;
}
