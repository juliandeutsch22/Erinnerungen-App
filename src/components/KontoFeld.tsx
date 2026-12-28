// KontoFeld.tsx — ein Eingabefeld der Anmelde- und Passwortmasken: die
// Beschriftung steht darüber und bleibt stehen, auch wenn schon etwas drinsteht.
import React from 'react';
import { View, type TextInputProps } from 'react-native';

import { InsetField } from '@/components/InsetField';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';

export function KontoFeld({ label, ...rest }: { label: string; ref?: React.Ref<TextInput> } & TextInputProps) {
  const colors = useColors();
  return (
    <View style={{ gap: Spacing.xs + 2 }}>
      <Type variant="label">{label}</Type>
      <InsetField>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoCorrect={false}
          {...rest}
          style={[{ minHeight: 46, paddingHorizontal: Spacing.md, fontSize: T.md, color: colors.text }, webNoOutline]}
        />
      </InsetField>
    </View>
  );
}
