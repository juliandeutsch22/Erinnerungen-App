// GeburtstagZeile.tsx — ein Geburtstag im Tag, neben den ganztägigen Terminen.
// Er hängt an der Person, also führt er auch zu ihr.
import { useRouter } from 'expo-router';
import { Cake, ChevronRight } from 'lucide-react-native';
import React from 'react';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { type Geburtstag, geburtstagSatz } from '@/lib/geburtstage';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export function GeburtstagZeile({ g }: { g: Geburtstag }) {
  const colors = useColors();
  const router = useRouter();
  return (
    <PressableScale
      accessibilityLabel={`${geburtstagSatz(g)}. Person öffnen`}
      onPress={() => router.push(`/person/${g.person.id}`)}
      pressedScale={0.99}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm }}
    >
      <Cake size={16} color={colors.teal} strokeWidth={2} />
      <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{geburtstagSatz(g)}</Type>
      <ChevronRight size={15} color={colors.text3} strokeWidth={2} />
    </PressableScale>
  );
}
