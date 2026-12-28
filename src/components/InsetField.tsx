// InsetField.tsx — der Rahmen eines Eingabefelds: Radius 12, sichtbare Kontur.
import React from 'react';
import { View, type ViewStyle } from 'react-native';

import { useColors } from '@/theme/ThemeProvider';
import { R } from '@/theme/theme.tokens';

export function InsetField({ children, style, radius = R.md }: { children: React.ReactNode; style?: ViewStyle; radius?: number }) {
  const colors = useColors();
  return (
    <View style={[{ borderRadius: radius, backgroundColor: colors.sunk, borderWidth: 1, borderColor: colors.border2, overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}
