// wischTypen.ts — die gemeinsame Schnittstelle der Wischzeile (iPhone und Browser).
import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';

export type WischAktion = {
  label: string;
  Icon: LucideIcon;
  onAktion: () => void;
  /** Rot beschriftet (Löschen). */
  gefahr?: boolean;
  /** Die Zeile verschwindet danach: sie fährt hinaus, statt zurückzugleiten. */
  entfernt?: boolean;
};

export type WischzeileProps = {
  /** Nach rechts gewischt — die Aktion kommt von links. */
  nachRechts?: WischAktion;
  /** Nach links gewischt — die Aktion kommt von rechts. */
  nachLinks?: WischAktion;
  children: ReactNode;
};
