// Chip.tsx — eine Wahl aus mehreren (Liste, Datum, Wiederholung). Gewählt heißt
// getönte Fläche mit feiner Kontur; die satte Füllung bleibt dem einen
// Hauptknopf der Ansicht. Für „genau eines von zwei, drei" gibt es <Segment/>.
import type { LucideIcon } from 'lucide-react-native';
import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { hapticSelect } from '@/lib/haptics';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

export function Chip({
  label,
  active = false,
  onPress,
  icon: Icon,
  accessibilityLabel,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: LucideIcon;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => {
        hapticSelect();
        onPress?.();
      }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: Spacing.xs,
          minHeight: 40,
          paddingHorizontal: Spacing.md - 2,
          borderRadius: R.md,
          backgroundColor: active ? colors.auswahl : colors.bg2,
          borderWidth: 1,
          borderColor: active ? colors.auswahlKontur : colors.border2,
        },
        style,
      ]}
    >
      {Icon && <Icon size={14} color={active ? colors.teal : colors.text3} strokeWidth={2} />}
      <Type variant="label" tone={active ? 'teal' : 'text2'}>
        {label}
      </Type>
    </PressableScale>
  );
}
