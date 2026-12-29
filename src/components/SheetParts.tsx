// SheetParts.tsx — geteilte Bausteine der Editor-Sheets, damit alle Sheets
// dieselbe Sprache sprechen (iOS-Grouped-Look): die gerundete Sammel-Karte,
// ihr an der Textkante eingerückter Trenner und der aufgeklappte Zeilen-Inhalt.
import type { LucideIcon } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { hapticSelect } from '@/lib/haptics';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

/** Gerundete Sammel-Fläche für Detail-/Aktionszeilen. */
export function Group({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ borderRadius: R.lg, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
      {children}
    </View>
  );
}

/** Trenner innerhalb der Gruppe — an der Textkante eingerückt (wie iOS). */
export function RowDivider() {
  const colors = useColors();
  return <View style={{ height: 1, backgroundColor: colors.border, marginLeft: Spacing.md * 2 + 18 }} />;
}

/** Aufgeklappter Inhalt einer Zeile — eingerückt, sitzt optisch an der Zeile. */
export function Expanded({ children }: { children: React.ReactNode }) {
  return <View style={{ paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, paddingTop: Spacing.xs }}>{children}</View>;
}

/** Eine Aktion im Fenster: Symbol, Wort, ganze Zeile antippbar. */
export function AktionsZeile({ Icon, label, gefahr, aktiv, rechts, onPress }: { Icon?: LucideIcon; label: string; gefahr?: boolean; aktiv?: boolean; rechts?: React.ReactNode; onPress: () => void }) {
  const colors = useColors();
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityState={{ selected: !!aktiv }}
      onPress={() => {
        hapticSelect();
        onPress();
      }}
      pressedScale={0.99}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 48, paddingHorizontal: Spacing.md }}
    >
      {Icon && <Icon size={18} color={gefahr ? colors.danger : colors.teal} strokeWidth={2} />}
      <Type variant="body" tone={gefahr ? 'danger' : 'text'} numberOfLines={1} style={{ flex: 1 }}>{label}</Type>
      {rechts}
    </PressableScale>
  );
}

/** Aktionen untereinander, mit Trennern dazwischen; was `false` ist, fehlt. */
export function Aktionen({ children }: { children: React.ReactNode }) {
  const da = React.Children.toArray(children);
  return (
    <Group>
      {da.map((k, i) => (
        <React.Fragment key={i}>
          {i > 0 && <RowDivider />}
          {k}
        </React.Fragment>
      ))}
    </Group>
  );
}
