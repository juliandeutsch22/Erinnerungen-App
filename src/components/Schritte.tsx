// Schritte.tsx — eine kurze Anleitung in den Masken, nummeriert. Ein Schritt kann
// Wege nach draußen tragen.
import React from 'react';
import { Linking, View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { Spacing, T } from '@/theme/theme.tokens';

export type Schritt = { text: string; wege?: { name: string; ziel: string }[]; mehr?: React.ReactNode };

export function Schritte({ liste }: { liste: Schritt[] }) {
  return (
    <View style={{ gap: Spacing.sm }}>
      {liste.map((s, i) => (
        <View key={s.text} style={{ flexDirection: 'row', gap: Spacing.sm }}>
          <Type variant="caption" tone="teal" style={{ width: 14, lineHeight: T.xs * 1.5 }}>{i + 1}</Type>
          <View style={{ flex: 1 }}>
            <Type variant="caption" tone="text2" style={{ lineHeight: T.xs * 1.5 }}>{s.text}</Type>
            {s.mehr}
            {s.wege?.map((w) => (
              <PressableScale key={w.ziel} accessibilityRole="link" accessibilityLabel={w.name} onPress={() => void Linking.openURL(w.ziel)} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs }}>
                <Type variant="label" tone="teal">{w.name}</Type>
              </PressableScale>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
