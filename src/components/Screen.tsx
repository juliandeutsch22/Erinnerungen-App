// Screen.tsx — der Rahmen jeder Seite: Raster im Grund, Safe-Area oben, Fußraum
// unten, begrenzte Inhaltsbreite.
import { useScrollToTop } from 'expo-router';
import React, { useRef } from 'react';
import { RefreshControl, ScrollViewProps, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop, useRasterImInhalt } from '@/components/Backdrop';
import { useNachOben } from '@/lib/nachOben';
import { useKeyboardHeight } from '@/lib/useKeyboardHeight';
import { useColors } from '@/theme/ThemeProvider';
import { MAX_CONTENT_WIDTH, QUICK_ADD_CLEARANCE, useBreit, useFussraum } from '@/theme/layout';
import { Spacing } from '@/theme/theme.tokens';

export type ScreenProps = ScrollViewProps & {
  children: React.ReactNode;
  /** Unten schwebt die Fußinsel (Bildschirme der fünf Bereiche). */
  withTabBar?: boolean;
  /** Unten schwebt die Eingabezeile. */
  mitZeile?: boolean;
  /** Pull-to-Refresh: Zustand + Handler. */
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Zugriff auf die Scroll-Methoden (z. B. scrollToEnd, wenn die Tastatur
   *  ein Eingabefeld am Seitenende freilegen muss). */
  scrollHandle?: React.MutableRefObject<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>;
};

export function Screen({ children, withTabBar = true, mitZeile = false, refreshing, onRefresh, scrollHandle, style, contentContainerStyle, ...rest }: ScreenProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const breit = useBreit();
  const raster = useRasterImInhalt();
  const ruhe = useFussraum({ insel: withTabBar, zeile: mitZeile });
  // Bei offener Tastatur liegt die Fußinsel dahinter: ihr Platz fehlte sonst über
  // der Tastatur. Im Browser regelt das public/index.html (`data-seite`).
  const tastatur = useKeyboardHeight() > 0 && !!rest.automaticallyAdjustKeyboardInsets;
  const fussraum = tastatur ? (mitZeile ? QUICK_ADD_CLEARANCE : 0) + Spacing.lg : ruhe;

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  // Tippen auf den bereits aktiven Bereich rollt nach oben (iOS-Standard).
  // Aus expo-router (SDK 56: vendored, KEIN @react-navigation-Import).
  const scrollRef = useRef<Animated.ScrollView>(null);
  useScrollToTop(scrollRef);
  useNachOben(() => scrollRef.current?.scrollTo({ y: 0, animated: true }));

  return (
    <View style={{ flex: 1 }}>
      <Backdrop scrollY={scrollY} ohneRaster={raster !== null} />
      <Animated.ScrollView
        ref={(node: React.ElementRef<typeof Animated.ScrollView> | null) => {
          (scrollRef as React.MutableRefObject<unknown>).current = node;
          if (scrollHandle) scrollHandle.current = node as unknown as { scrollToEnd: (o?: { animated?: boolean }) => void } | null;
        }}
        {...({ dataSet: { seite: mitZeile ? 'zeile' : '' } } as object)}
        style={[{ backgroundColor: 'transparent' }, style]}
        contentContainerStyle={[
          raster,
          { paddingTop: insets.top + (breit ? Spacing.xl : Spacing.md), paddingBottom: fussraum, paddingHorizontal: breit ? Spacing.xl : Spacing.md },
          contentContainerStyle,
        ]}
        keyboardShouldPersistTaps="handled"
        onScroll={raster ? undefined : onScroll}
        scrollEventThrottle={16}
        refreshControl={
          onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.teal} /> : undefined
        }
        {...rest}
      >
        <View style={styles.center}>
          <View style={{ width: '100%', maxWidth: MAX_CONTENT_WIDTH, gap: Spacing.md }}>{children}</View>
        </View>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', width: '100%' },
});
