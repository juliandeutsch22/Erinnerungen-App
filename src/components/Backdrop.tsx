// Backdrop.tsx — der Grund der App: ein weißer Plan mit leisem Raster. Zellen zu
// 24 px, jede vierte Linie eine Spur kräftiger. Das Raster liegt nur im Grund,
// nie über Text, Blättern oder Bedienung, und rollt mit dem Inhalt mit.
import React, { useId } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';

import { useColors } from '@/theme/ThemeProvider';

const FELD = 96;
const NEBEN = 'M24.5 0V96M48.5 0V96M72.5 0V96M0 24.5H96M0 48.5H96M0 72.5H96';
const HAUPT = 'M0.5 0V96M0 0.5H96';

/** Das Raster als Grund des Rollinhalts (nur Browser). Safari rollt den Inhalt,
 *  ohne auf JavaScript zu warten: ein Raster, das daneben mitgerechnet wird, hinkt
 *  immer etwas nach und zittert. So hängt es fest daran. */
export function useRasterImInhalt(): ViewStyle | null {
  const { rasterNeben, rasterHaupt } = useColors();
  if (Platform.OS !== 'web') return null;
  const bild = `<svg xmlns="http://www.w3.org/2000/svg" width="${FELD}" height="${FELD}"><path d="${NEBEN}" stroke="${rasterNeben}"/><path d="${HAUPT}" stroke="${rasterHaupt}"/></svg>`;
  return { flexGrow: 1, backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(bild)}")`, backgroundSize: `${FELD}px ${FELD}px` } as ViewStyle;
}

export function Backdrop({ scrollY, ohneRaster = false }: { scrollY?: SharedValue<number>; /** Das Raster liegt im Inhalt (`useRasterImInhalt`). */ ohneRaster?: boolean }) {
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
      {!ohneRaster && <Animated.View style={[StyleSheet.absoluteFill, { bottom: -FELD }, mitrollen]}>
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id={id} patternUnits="userSpaceOnUse" width={FELD} height={FELD}>
              <Path d={NEBEN} stroke={colors.rasterNeben} strokeWidth="1" />
              <Path d={HAUPT} stroke={colors.rasterHaupt} strokeWidth="1" />
            </Pattern>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </Animated.View>}
    </View>
  );
}
