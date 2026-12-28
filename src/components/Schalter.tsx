// Schalter.tsx — Ein/Aus. Der Schieber sagt den Stand durch Lage UND Farbe.
// `SchalterBild` allein, wo schon die ganze Zeile antippbar ist.
import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { hapticSelect } from '@/lib/haptics';
import { uebergang } from '@/lib/uebergang';
import { springConfig } from '@/theme/motion.tokens';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';

const BREIT = 46;
const HOCH = 28;
const KNOPF = 22;

export function SchalterBild({ an }: { an: boolean }) {
  const colors = useColors();
  const reduced = useReducedMotion();
  const p = useSharedValue(an ? 1 : 0);
  useEffect(() => {
    p.value = reduced ? (an ? 1 : 0) : withSpring(an ? 1 : 0, springConfig('snappy'));
  }, [an, reduced, p]);
  const knopf = useAnimatedStyle(() => ({ transform: [{ translateX: p.value * (BREIT - KNOPF - 6) }] }));
  return (
    <View
      style={{
        width: BREIT,
        height: HOCH,
        borderRadius: HOCH / 2,
        borderWidth: 1,
        borderColor: an ? colors.fill : colors.border3,
        backgroundColor: an ? colors.fill : colors.bg4,
        padding: 2,
        ...uebergang('background-color, border-color'),
      }}
    >
      <Animated.View style={[{ width: KNOPF, height: KNOPF, borderRadius: KNOPF / 2, backgroundColor: an ? colors.auf : colors.border3, ...uebergang('background-color') }, knopf]} />
    </View>
  );
}

export function Schalter({ an, onWechsel, accessibilityLabel }: { an: boolean; onWechsel: () => void; accessibilityLabel: string }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: an }}
      aria-checked={an}
      onPress={() => {
        hapticSelect();
        onWechsel();
      }}
      style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' }}
    >
      <SchalterBild an={an} />
    </Pressable>
  );
}
