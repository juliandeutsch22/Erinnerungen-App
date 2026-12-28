// PressableScale.web.tsx — der Druckpunkt als CSS-Übergang: hinein rasch, heraus
// weich, und mitten im Lauf umkehrbar. Jede Zeile hat mehrere davon; so kostet
// keiner etwas, solange niemand drückt.
//
// Kleines gibt nach, Breites (eine Zeile, ein Knopf über das ganze Blatt) dunkelt
// ab: auf voller Breite wandert die Schrift beim Verkleinern sichtbar und zittert.
import React, { useState } from 'react';
import { type GestureResponderEvent, Pressable, type StyleProp, type ViewStyle } from 'react-native';

import type { PressableScaleProps } from '@/components/PressableScale';
import { AUS } from '@/lib/gleiten';
import { Dur } from '@/theme/motion.tokens';
import { useReducedMotion } from '@/theme/ThemeProvider';

/** Ab dieser Breite (px) wird abgedunkelt statt verkleinert. */
const BREIT = 220;
/** Kurz warten, sonst zuckte alles, worauf ein Rollen beginnt. Ein rascher Tipp
 *  zeigt den Druck trotzdem. */
const WARTET_MS = 90;

export function PressableScale({ pressedScale = 0.96, style, children, onPressIn, ...rest }: PressableScaleProps) {
  const reduced = useReducedMotion();
  const [breit, setBreit] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      {...({ delayPressIn: WARTET_MS } as object)}
      {...rest}
      onPressIn={(e: GestureResponderEvent) => {
        setBreit((e.currentTarget as unknown as HTMLElement).offsetWidth >= BREIT);
        onPressIn?.(e);
      }}
      style={({ pressed }): StyleProp<ViewStyle> => [
        style,
        {
          transitionProperty: 'transform, opacity, background-color, border-color',
          transitionDuration: `${pressed ? Dur.press : Dur.pressOut}ms`,
          transitionTimingFunction: AUS,
        } as object,
        pressed && pressedScale < 1 && (reduced || breit ? { opacity: 0.6 } : { transform: [{ scale: pressedScale }] }),
      ]}
    >
      {children}
    </Pressable>
  );
}
