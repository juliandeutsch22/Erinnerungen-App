// SwipeActionSlide.tsx — die Aktionsfläche der Wischzeile am iPhone. Sie klebt an
// der Zeilenkante und gleitet mit ihr herein, liegt also nie unter dem Inhalt.
// Ruhe und „gilt beim Loslassen" sind zwei Schichten, die ineinander blenden:
// die Farbe eines Symbols lässt sich im UI-Thread nicht umfärben.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { interpolate, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { Type } from '@/components/Type';
import type { WischAktion } from '@/components/wischTypen';
import { useColors } from '@/theme/ThemeProvider';
import { R } from '@/theme/theme.tokens';

const BREITE = 112;
const FUGE = 10;

export function SwipeActionSlide({
  side,
  aktion,
  schwelle,
  translation,
}: {
  /** 'left' = linke Aktion (Wisch nach rechts), 'right' = rechte (Wisch nach links). */
  side: 'left' | 'right';
  aktion: WischAktion;
  schwelle: number;
  /** Weg der Zeile (SharedValue aus render*Actions). */
  translation: SharedValue<number>;
}) {
  const colors = useColors();
  const { Icon, label, gefahr } = aktion;
  const gleiten = useAnimatedStyle(() => ({
    transform: [{ translateX: side === 'left' ? -BREITE + translation.value : BREITE + translation.value }],
  }));
  const scharf = useAnimatedStyle(() => ({
    opacity: interpolate(Math.abs(translation.value), [schwelle - 10, schwelle], [0, 1], 'clamp'),
  }));

  const schicht = (grund: string, ton: 'danger' | 'teal' | 'auf') => (
    <View style={[StyleSheet.absoluteFill, { borderRadius: R.md, backgroundColor: grund, alignItems: 'center', justifyContent: 'center', gap: 2 }]}>
      <Icon size={18} color={colors[ton]} strokeWidth={2} />
      <Type variant="caption" tone={ton} numberOfLines={1}>{label}</Type>
    </View>
  );

  return (
    <View style={{ width: BREITE, overflow: 'hidden' }}>
      <Animated.View style={[{ flex: 1, marginVertical: 2, [side === 'left' ? 'marginRight' : 'marginLeft']: FUGE }, gleiten]}>
        {schicht(colors.auswahl, gefahr ? 'danger' : 'teal')}
        <Animated.View style={[StyleSheet.absoluteFill, scharf]}>{schicht(colors.fill, 'auf')}</Animated.View>
      </Animated.View>
    </View>
  );
}
