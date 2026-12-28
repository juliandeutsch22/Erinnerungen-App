// Glass.tsx — die Flächen der App. (Der Name stammt aus der ersten Fassung.)
//
//   card  Arbeitsblatt: weiß, feine Kontur, Radius 16, KEIN Schatten
//   bar   Insel: schwebt über der Seite, Radius 24, weicher Schatten
//   pill  kleine Marke oder Meldung, Radius 12
import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

import { webAbschneiden } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { R, Shadow } from '@/theme/theme.tokens';

export type GlassVariant = 'card' | 'pill' | 'bar';

const RADIUS: Record<GlassVariant, number> = { card: R.lg, pill: R.md, bar: R.xxl };

export type GlassProps = {
  variant?: GlassVariant;
  radius?: number;
  /** Eigene Flächenfarbe; dann ohne Kontur. */
  tint?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

export function Glass({ variant = 'card', radius, tint, style, contentStyle, children }: GlassProps) {
  const colors = useColors();
  const borderRadius = radius ?? RADIUS[variant];
  return (
    <View
      style={[
        {
          borderRadius,
          backgroundColor: tint ?? colors.bg2,
          borderWidth: 1,
          borderColor: tint ?? colors.border,
        },
        variant === 'bar' ? Shadow.insel : null,
        style,
      ]}
    >
      {/* Geschnitten wird innen: ein `overflow` außen nähme am iPhone den Schatten weg.
          Im Browser mit `clip`: `hidden` ließe sich trotzdem seitlich rollen, sobald
          die Aktionsfläche einer Wischzeile über den Rand ragt. */}
      <View style={[{ borderRadius: borderRadius - 1, overflow: 'hidden' }, webAbschneiden, contentStyle]}>{children}</View>
    </View>
  );
}
