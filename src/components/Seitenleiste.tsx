// Seitenleiste.tsx — die Navigation ab Tablet: eine dunkle Leiste, die neben ALLEN
// Seiten stehen bleibt. Das Blei hängt an einem Seil neben dem Bereich, in dem
// man steht, und wird beim Wechsel herabgelassen oder eingeholt.
import { usePathname, useRouter } from 'expo-router';
import { type LucideIcon, Settings, Sparkles } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BEREICHE, type Bereich, bereichVon } from '@/components/bereiche';
import { Lot } from '@/components/Lot';
import { Type } from '@/components/Type';
import { hapticSelect } from '@/lib/haptics';
import { nachOben } from '@/lib/nachOben';
import { LEISTE_BREITE } from '@/theme/layout';
import { springConfig } from '@/theme/motion.tokens';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

const ZEILE = 44;
const TRENNER = 25;

const UNTEN = [
  { pfad: '/chats', label: 'Assistent', Icon: Sparkles },
  { pfad: '/einstellungen', label: 'Einstellungen', Icon: Settings },
] as const;

export function Seitenleiste() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pfad = usePathname();
  const reduced = useReducedMotion();

  // Eine Seite ohne eigenen Bereich (Rückblick, Journal) lässt das Blei, wo es war.
  const [zuletzt, setZuletzt] = useState<Bereich>('heute');
  const jetzt = bereichVon(pfad);
  useEffect(() => {
    if (jetzt) setZuletzt(jetzt);
  }, [jetzt]);
  const unten = UNTEN.findIndex((u) => pfad === u.pfad || (u.pfad === '/chats' && pfad.startsWith('/chat/')));
  const bereich = BEREICHE.findIndex((b) => b.name === (jetzt ?? zuletzt));
  const ziel = unten >= 0 ? (BEREICHE.length + unten) * ZEILE + TRENNER : bereich * ZEILE;

  const y = useSharedValue(ziel);
  useEffect(() => {
    y.value = reduced ? ziel : withSpring(ziel, springConfig('gentle'));
  }, [ziel, reduced, y]);
  const blei = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const seil = useAnimatedStyle(() => ({ height: Math.max(0, y.value) }));

  const gehe = (ort: string) => {
    hapticSelect();
    if (pfad === ort) nachOben();
    else if (router.canDismiss()) router.dismissTo(ort as never);
    else router.navigate(ort as never);
  };

  return (
    <View accessibilityRole="menu" style={{ width: LEISTE_BREITE, backgroundColor: colors.dunkel, paddingTop: insets.top + Spacing.lg, paddingBottom: insets.bottom + Spacing.md }}>
      <Type variant="heading" tone="auf" style={{ paddingHorizontal: Spacing.lg, marginBottom: Spacing.lg }}>Stoa</Type>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: Spacing.md }}>
        <View>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -8, top: 18, width: 1, backgroundColor: colors.dunkelAkzent }, seil]} />
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -12, top: 15 }, blei]}>
            <Lot color={colors.auf} />
          </Animated.View>
          {BEREICHE.map((b, i) => (
            <Punkt key={b.name} label={b.label} Icon={b.Icon} aktiv={unten < 0 && i === bereich} onPress={() => gehe(`/${b.name}`)} />
          ))}
          <View style={{ height: TRENNER, justifyContent: 'center' }}>
            <View style={{ height: 1, backgroundColor: colors.dunkelWahl }} />
          </View>
          {UNTEN.map((u, i) => (
            <Punkt key={u.pfad} label={u.label} Icon={u.Icon} aktiv={i === unten} onPress={() => (pfad === u.pfad ? nachOben() : router.push(u.pfad))} />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function Punkt({ label, Icon, aktiv, onPress }: { label: string; Icon: LucideIcon; aktiv: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      accessibilityState={{ selected: aktiv }}
      onPress={onPress}
      style={({ pressed }) => ({
        height: ZEILE,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm + 4,
        paddingHorizontal: Spacing.sm + 4,
        borderRadius: R.sm,
        backgroundColor: aktiv || pressed ? colors.dunkelWahl : 'transparent',
      })}
    >
      <Icon size={18} color={aktiv ? colors.auf : colors.dunkelText} strokeWidth={1.75} />
      <Type variant="body" tone={aktiv ? 'auf' : 'dunkelText'} style={{ fontWeight: aktiv ? '500' : '400' }}>{label}</Type>
    </Pressable>
  );
}
