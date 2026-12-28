// PressableScale.web.tsx — der Druckpunkt als CSS-Übergang: hinein rasch, heraus
// weich, und mitten im Lauf umkehrbar. Jede Zeile hat mehrere davon; so kostet
// keiner etwas, solange niemand drückt.
import React from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import type { PressableScaleProps } from '@/components/PressableScale';
import { AUS } from '@/lib/gleiten';
import { Dur } from '@/theme/motion.tokens';
import { useReducedMotion } from '@/theme/ThemeProvider';

export function PressableScale({ pressedScale = 0.96, style, children, ...rest }: PressableScaleProps) {
  const reduced = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={({ pressed }): StyleProp<ViewStyle> => [
        style,
        {
          transitionProperty: 'transform, opacity, background-color, border-color',
          transitionDuration: `${pressed ? Dur.press : Dur.pressOut}ms`,
          transitionTimingFunction: AUS,
        } as object,
        pressed && (reduced ? { opacity: 0.7 } : { transform: [{ scale: pressedScale }] }),
      ]}
    >
      {children}
    </Pressable>
  );
}
