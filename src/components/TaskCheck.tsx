// TaskCheck.tsx — das Kästchen zum Abhaken, mit Federung und Erfolgs-Haptik.
import { Check } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { PressableScale } from '@/components/PressableScale';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { springConfig } from '@/theme/motion.tokens';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';
import { R } from '@/theme/theme.tokens';

const NODE = 24;

export function TaskCheck({
  checked,
  onToggle,
  accessibilityLabel,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  accessibilityLabel: string;
}) {
  const colors = useColors();
  const reduced = useReducedMotion();
  const fill = useSharedValue(checked ? 1 : 0);

  useEffect(() => {
    const target = checked ? 1 : 0;
    fill.value = reduced ? target : withSpring(target, springConfig('tight'));
  }, [checked, reduced, fill]);

  const fillStyle = useAnimatedStyle(() => ({ opacity: fill.value, transform: [{ scale: 0.4 + fill.value * 0.6 }] }));
  const checkStyle = useAnimatedStyle(() => ({ opacity: fill.value }));

  return (
    <PressableScale
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        const next = !checked;
        if (next) hapticSuccess();
        else hapticSelect();
        onToggle(next);
      }}
      pressedScale={0.88}
      // Großzügige Trefferfläche (44 px) um das 24-px-Kästchen.
      style={{ padding: 10, margin: -10 }}
    >
      <View
        style={{
          width: NODE,
          height: NODE,
          borderRadius: R.xs,
          borderWidth: 1.5,
          borderColor: checked ? colors.fill : colors.border3,
          backgroundColor: colors.bg2,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <Animated.View style={[{ position: 'absolute', width: NODE, height: NODE, backgroundColor: colors.fill }, fillStyle]} />
        <Animated.View style={checkStyle}>
          <Check size={15} color={colors.auf} strokeWidth={2.6} />
        </Animated.View>
      </View>
    </PressableScale>
  );
}
