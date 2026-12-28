// ProgressLine.tsx — die Messlatte: wie weit etwas gediehen ist. Eine Maßlinie mit
// zwei Endstrichen, die gegangene Strecke kräftig. Den Stand sagt immer auch ein
// Text daneben, nie die Latte allein.
import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useColors, useReducedMotion } from '@/theme/ThemeProvider';

const HOCH = 7;
const STRICH = 3;

export function ProgressLine({ ratio, color }: {
  /** Füllstand 0–1. */
  ratio: number;
  /** Farbe der Strecke (sonst Petrol). */
  color?: string;
}) {
  const colors = useColors();
  const reduced = useReducedMotion();
  // Sichtbarer Mindest-Anteil, sobald überhaupt etwas geschafft ist.
  const target = ratio <= 0 ? 0 : Math.max(0.04, Math.min(1, ratio));
  const p = useSharedValue(reduced ? target : 0);

  useEffect(() => {
    p.value = reduced ? target : withTiming(target, { duration: 420, easing: Easing.out(Easing.cubic) });
  }, [target, reduced, p]);

  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: p.value }] }));
  const ende = { position: 'absolute', top: 0, width: 1, height: HOCH, backgroundColor: colors.border3 } as const;

  return (
    <View style={{ height: HOCH, justifyContent: 'center' }}>
      <View style={{ height: 1, backgroundColor: colors.border2 }} />
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: (HOCH - STRICH) / 2, height: STRICH, transformOrigin: 'left', backgroundColor: color ?? colors.teal }, fill]} />
      <View style={[ende, { left: 0 }]} />
      <View style={[ende, { right: 0 }]} />
    </View>
  );
}
