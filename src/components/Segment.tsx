// Segment.tsx — genau eines von zwei bis vier, in einem gemeinsamen Rahmen. Die
// Auswahlfläche gleitet zum neuen Fach.
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Type } from '@/components/Type';
import { hapticSelect } from '@/lib/haptics';
import { uebergang } from '@/lib/uebergang';
import { springConfig } from '@/theme/motion.tokens';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';
import { R } from '@/theme/theme.tokens';

export function Segment<W extends string>({
  werte,
  wert,
  onWahl,
}: {
  werte: readonly { value: W; label: string; accessibilityLabel?: string }[];
  wert: W;
  onWahl: (wert: W) => void;
}) {
  const colors = useColors();
  const reduced = useReducedMotion();
  const [breite, setBreite] = useState(0);
  const fach = Math.max(0, werte.findIndex((w) => w.value === wert));
  const x = useSharedValue(fach);
  useEffect(() => {
    x.value = reduced ? fach : withSpring(fach, springConfig('snappy'));
  }, [fach, reduced, x]);
  const je = breite / werte.length;
  const wahl = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * je }] }));

  return (
    <View
      style={{ borderRadius: R.md, borderWidth: 1, borderColor: colors.border2, backgroundColor: colors.bg2, overflow: 'hidden' }}
    >
      <View style={{ flexDirection: 'row' }} onLayout={(e) => setBreite(e.nativeEvent.layout.width)}>
        {breite > 0 && (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: je, backgroundColor: colors.auswahl }, wahl]} />
        )}
        {werte.map((w) => {
          const an = w.value === wert;
          return (
            <Pressable
              key={w.value}
              accessibilityRole="button"
              accessibilityLabel={w.accessibilityLabel ?? w.label}
              accessibilityState={{ selected: an }}
              onPress={() => {
                hapticSelect();
                onWahl(w.value);
              }}
              style={{ flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}
            >
              <Type variant="label" tone={an ? 'teal' : 'text2'} numberOfLines={1} style={uebergang('color')}>{w.label}</Type>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
