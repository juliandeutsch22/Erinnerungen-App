// GlassTabBar.tsx — die Fußinsel am Handy: fünf Bereiche, eine Auswahlfläche, die
// zum neuen Bereich gleitet, und darüber das Senkblei („hier stehst du").
// Ab Tablet steht stattdessen die <Seitenleiste/>.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { BEREICHE } from '@/components/bereiche';
import { Glass } from '@/components/Glass';
import { Lot } from '@/components/Lot';
import { Type } from '@/components/Type';
import { hapticSelect } from '@/lib/haptics';
import { useTastaturImSchirm } from '@/lib/tastatur';
import { uebergang } from '@/lib/uebergang';
import { Dur, springConfig } from '@/theme/motion.tokens';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';
import { TAB_BAR_HEIGHT, useBreit, useRandUnten } from '@/theme/layout';
import { R, Spacing, T } from '@/theme/theme.tokens';

const RAND = 5;
/** So weit ragt das Blei über die Insel hinaus. */
const BLEI_UEBER = 11;

// Minimaler lokaler Typ für die expo-router/React-Navigation-Tab-Bar-Props
// (@react-navigation/bottom-tabs ist nur transitiv vorhanden, daher kein direkter Import).
type TabBarProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  navigation: {
    emit: (e: { type: 'tabPress'; target: string; canPreventDefault: true }) => { defaultPrevented: boolean };
    navigate: (name: never) => void;
  };
};

export function GlassTabBar(props: TabBarProps) {
  const breit = useBreit();
  // Über der Tastatur ist kein Platz für sie — am iPhone liegt sie dann dahinter.
  const tastatur = useTastaturImSchirm();
  return breit || tastatur ? null : <Insel {...props} />;
}

function Insel({ state, navigation }: TabBarProps) {
  const colors = useColors();
  const reduced = useReducedMotion();
  const unten = useRandUnten();
  const [breite, setBreite] = useState(0);
  const je = breite / state.routes.length;

  const x = useSharedValue(state.index);
  useEffect(() => {
    x.value = reduced ? state.index : withSpring(state.index, springConfig('snappy'));
  }, [state.index, reduced, x]);
  const gleiten = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * je }] }));

  return (
    <View pointerEvents="box-none" style={[styles.host, { paddingBottom: unten }]}>
      <View style={styles.bar}>
        <Glass variant="bar" contentStyle={{ height: TAB_BAR_HEIGHT - 2, padding: RAND }}>
          <View style={{ flex: 1, flexDirection: 'row' }} onLayout={(e) => setBreite(e.nativeEvent.layout.width)}>
            {breite > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: je, borderRadius: R.xxl - RAND, backgroundColor: colors.auswahl }, gleiten]}
              />
            )}
            {state.routes.map((route, index) => (
              <Reiter
                key={route.key}
                name={route.name}
                aktiv={state.index === index}
                onPress={() => {
                  const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                  if (state.index !== index && !event.defaultPrevented) {
                    hapticSelect();
                    navigation.navigate(route.name as never);
                  }
                }}
              />
            ))}
          </View>
        </Glass>
        {breite > 0 && (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: RAND + 1, top: -BLEI_UEBER, width: je, alignItems: 'center' }, gleiten]}>
            <Lot color={colors.teal} faden={4} />
          </Animated.View>
        )}
      </View>
    </View>
  );
}

function Reiter({ name, aktiv, onPress }: { name: string; aktiv: boolean; onPress: () => void }) {
  const colors = useColors();
  const { Icon, label } = BEREICHE.find((b) => b.name === name) ?? BEREICHE[0];
  // Bewusst KEIN Scale auf dem Icon: iOS rastert SVGs beim Skalieren als
  // Bitmap → Icons wirken während der Animation kurz verpixelt.
  const pressed = useSharedValue(0);
  const druck = useAnimatedStyle(() => ({ opacity: 1 - pressed.value * 0.35 }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: aktiv }}
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => {
        pressed.value = withTiming(1, { duration: Dur.press });
      }}
      onPressOut={() => {
        pressed.value = withTiming(0, { duration: Dur.pressOut });
      }}
      style={styles.tab}
    >
      <Animated.View style={[{ alignItems: 'center', gap: 2, paddingTop: 4 }, druck]}>
        <Icon size={21} color={aktiv ? colors.teal : colors.text3} strokeWidth={1.75} />
        <Type variant="caption" tone={aktiv ? 'teal' : 'text3'} style={{ fontSize: T.xs, lineHeight: 16, fontWeight: aktiv ? '500' : '400', ...uebergang('color') }}>
          {label}
        </Type>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: Spacing.sm, alignItems: 'center' },
  bar: { width: '100%', maxWidth: 480 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
