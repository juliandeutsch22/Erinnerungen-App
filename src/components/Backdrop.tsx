// Backdrop.tsx — der Grund der App: ein weißer Plan mit leisem Raster. Zellen zu
// 24 px, jede vierte Linie eine Spur kräftiger. Das Raster liegt nur im Grund,
// nie über Text, Blättern oder Bedienung, und rollt mit dem Inhalt mit.
import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';

import { useColors } from '@/theme/ThemeProvider';

const FELD = 96;

export function Backdrop({ scrollY }: { scrollY?: SharedValue<number> }) {
  const colors = useColors();
  // Je Bildschirm eine eigene Kennung: verdeckte Bildschirme bleiben im Baum,
  // und ein Muster in einem ausgeblendeten SVG zeichnet der Browser nicht.
  const id = `raster-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  // Das Muster wiederholt sich alle 96 px — mehr als eine Kachel Weg braucht es nie.
  const mitrollen = useAnimatedStyle(() => {
    const y = scrollY ? scrollY.value % FELD : 0;
    return { transform: [{ translateY: -(y < 0 ? y + FELD : y) }] };
  });
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg, overflow: 'hidden' }]} pointerEvents="none" {...({ dataSet: { grund: '' } } as object)}>
      <Animated.View style={[StyleSheet.absoluteFill, { bottom: -FELD }, mitrollen]}>
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id={id} patternUnits="userSpaceOnUse" width={FELD} height={FELD}>
              <Path d="M24.5 0V96M48.5 0V96M72.5 0V96M0 24.5H96M0 48.5H96M0 72.5H96" stroke={colors.rasterNeben} strokeWidth="1" />
              <Path d="M0.5 0V96M0 0.5H96" stroke={colors.rasterHaupt} strokeWidth="1" />
            </Pattern>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </Animated.View>
    </View>
  );
}
