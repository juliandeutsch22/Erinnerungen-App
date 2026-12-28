// Kaestchen.tsx — das Zeichen für „gewählt" und „erledigt": eckig, nie rund.
// Nur das Bild; antippbar ist die Zeile oder der Knopf darum herum. Beim Setzen
// füllt es sich, im Browser zeichnet sich dazu der Haken (Kaestchen.web.tsx).
import { Check } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { springConfig } from '@/theme/motion.tokens';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';
import { R } from '@/theme/theme.tokens';

export function Kaestchen({ an, groesse = 18 }: { an: boolean; groesse?: number }) {
  const colors = useColors();
  const reduced = useReducedMotion();
  const voll = useSharedValue(an ? 1 : 0);
  useEffect(() => {
    voll.value = reduced ? (an ? 1 : 0) : withSpring(an ? 1 : 0, springConfig('tight'));
  }, [an, reduced, voll]);
  const flaeche = useAnimatedStyle(() => ({ opacity: voll.value, transform: [{ scale: 0.4 + voll.value * 0.6 }] }));
  const haken = useAnimatedStyle(() => ({ opacity: voll.value }));
  return (
    <View
      style={{
        width: groesse,
        height: groesse,
        borderRadius: R.xs,
        borderWidth: 1.5,
        borderColor: an ? colors.fill : colors.border3,
        backgroundColor: colors.bg2,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.fill }, flaeche]} />
      <Animated.View style={haken}>
        <Check size={Math.round(groesse * 0.64)} color={colors.auf} strokeWidth={2.8} />
      </Animated.View>
    </View>
  );
}
