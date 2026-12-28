// Gleitet.web.tsx — wie Gleitet.tsx, als CSS-Übergang. Ihn zeichnet der Browser
// selbst: er läuft auch dann ruhig, wenn React nebenher eine ganze Seite aufbaut,
// und lässt sich mitten im Weg umlenken.
import React from 'react';
import { View } from 'react-native';

import type { GleitetProps } from '@/components/Gleitet';
import { uebergang } from '@/lib/uebergang';
import { useReducedMotion } from '@/theme/ThemeProvider';

export function Gleitet({ x = 0, y = 0, dreh = 0, style, children }: GleitetProps) {
  const reduced = useReducedMotion();
  return (
    <View
      pointerEvents="none"
      style={[
        style,
        { transform: [{ translateX: x }, { translateY: y }, { rotate: `${dreh}deg` }] },
        // Die Farbe wechselt mit (der Knopf des Schalters).
        !reduced && uebergang('transform, background-color', 240),
      ]}
    >
      {children}
    </View>
  );
}
