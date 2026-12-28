// GlassPanel.tsx — das Arbeitsblatt, auf dem Inhalt lebt. Abschnitte darin
// trennt eine <Seam/>, nie ein zweites Blatt: keine Karte in einer Karte.
import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';

import { Glass } from '@/components/Glass';
import { Spacing } from '@/theme/theme.tokens';

export function GlassPanel({ children, style, padded = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  return (
    <Glass variant="card" style={style} contentStyle={padded ? { padding: Spacing.lg } : undefined}>
      {children}
    </Glass>
  );
}
