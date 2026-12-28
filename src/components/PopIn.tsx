// PopIn.tsx — kleiner Auftritt für bedingt gerenderte Elemente (Senden-Button,
// Parser-Chips): wächst beim Mounten das letzte Stück auf volle Größe,
// statt hart aufzupoppen. Eine Bewegung pro Aktion; Reduced-Motion → sofort da.
//
// Seit v1.58.0 kann er auch WIEDER GEHEN. Vorher federte alles herein und
// verschwand dann hart — und ein harter Schnitt nach einem weichen Auftritt
// liest sich als Fehler, nicht als Ruhe. Wer einen Abgang will, steuert
// `sichtbar` und räumt in `onWeg` auf (erst dann wird abgebaut).
//
// `von` ist die Anfangsgröße: nie weit unter 0.9, sonst kommt etwas aus dem
// Nichts. Eine MELDUNG soll erscheinen, nicht auftreten: 0.94, weiche Feder.
import React, { useEffect } from 'react';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Dur, Ease, springConfig, type SpringToken } from '@/theme/motion.tokens';
import { useReducedMotion } from '@/theme/ThemeProvider';

export type PopInProps = {
  children: React.ReactNode;
  von?: number;
  /** Kommt von so weit unten (px) und geht dorthin zurück. */
  ty?: number;
  feder?: SpringToken;
  /** Steuert den Abgang. Default `true` = kein Abgang. */
  sichtbar?: boolean;
  /** Läuft NACH dem Ausblenden — hier abbauen, nicht vorher. */
  onWeg?: () => void;
};

export function PopIn({ children, von = 0.9, ty = 0, feder = 'snappy', sichtbar = true, onWeg }: PopInProps) {
  const reduced = useReducedMotion();
  const p = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (sichtbar) {
      p.value = reduced ? 1 : withSpring(1, springConfig(feder));
      return;
    }
    if (reduced) {
      onWeg?.();
      return;
    }
    // Abgang bewusst mit `withTiming`, nicht mit einer Feder: eine Feder
    // schwingt am Ende nach, und etwas, das im Verschwinden noch zappelt,
    // wirkt unentschlossen. Ease.out, kurz — der Nutzer hat hier nichts mehr
    // zu entscheiden, das System räumt nur auf.
    p.value = withTiming(0, { duration: Dur.pressOut, easing: Ease.out }, (fertig) => {
      if (fertig && onWeg) runOnJS(onWeg)();
    });
    // `onWeg` bewusst NICHT in den Abhängigkeiten: eine bei jedem Rendern neu
    // gebaute Funktion würde den Abgang sonst endlos neu starten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sichtbar, reduced, feder, p]);

  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * ty }, { scale: von + p.value * (1 - von) }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}
