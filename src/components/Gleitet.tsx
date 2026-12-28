// Gleitet.tsx — etwas rückt an seine neue Stelle (Auswahlfläche, Blei, Schieber,
// Pfeil). Die Feder kommt an, ohne darüber hinauszuschwingen. Im Browser zeichnet
// ein CSS-Übergang (Gleitet.web.tsx).
import React, { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { springConfig } from '@/theme/motion.tokens';
import { useReducedMotion } from '@/theme/ThemeProvider';

export type GleitetProps = {
  x?: number;
  y?: number;
  /** Drehung in Grad. */
  dreh?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

export function Gleitet({ x = 0, y = 0, dreh = 0, style, children }: GleitetProps) {
  const reduced = useReducedMotion();
  const sx = useSharedValue(x);
  const sy = useSharedValue(y);
  const sd = useSharedValue(dreh);
  useEffect(() => {
    const hin = (ziel: number) => (reduced ? ziel : withSpring(ziel, springConfig('snappy')));
    sx.value = hin(x);
    sy.value = hin(y);
    sd.value = hin(dreh);
  }, [x, y, dreh, reduced, sx, sy, sd]);
  const lage = useAnimatedStyle(() => ({ transform: [{ translateX: sx.value }, { translateY: sy.value }, { rotate: `${sd.value}deg` }] }));
  return <Animated.View pointerEvents="none" style={[style, lage]}>{children}</Animated.View>;
}
