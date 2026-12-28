// Angehaengt.tsx — Aufgaben, die an einem Termin hängen, eingerückt unter ihm.
// Die feine Leiste ist die Klammer: der Termin wird zum kleinen Projekt.
// „Heute" und der Kalender zeigen es gleich.
import React from 'react';
import { View } from 'react-native';

import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export function Angehaengt({ children }: { children: React.ReactNode[] | undefined }) {
  const colors = useColors();
  if (!children || children.length === 0) return null;
  return (
    <View style={{ marginLeft: Spacing.lg, marginBottom: Spacing.xs, paddingLeft: Spacing.md, borderLeftWidth: 2, borderLeftColor: colors.chipBorder }}>
      {children}
    </View>
  );
}
