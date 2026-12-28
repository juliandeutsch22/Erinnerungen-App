// Seam.tsx — die Trennung zwischen zwei Abschnitten eines Blatts: eine Haarlinie.
import React from 'react';
import { View } from 'react-native';

import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export function Seam({ marginVertical = Spacing.lg }: { marginVertical?: number }) {
  const colors = useColors();
  return <View style={{ marginVertical, height: 1, backgroundColor: colors.border }} />;
}
