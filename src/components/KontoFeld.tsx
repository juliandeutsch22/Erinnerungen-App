// KontoFeld.tsx — ein Eingabefeld der Anmelde- und Passwortmasken.
import React from 'react';
import { TextInput, type TextInputProps } from 'react-native';

import { InsetField } from '@/components/InsetField';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';

export function KontoFeld({ label, ...rest }: { label: string; ref?: React.Ref<TextInput> } & TextInputProps) {
  const colors = useColors();
  return (
    <InsetField>
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={colors.text3}
        autoCapitalize="none"
        autoCorrect={false}
        {...rest}
        style={[{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm + 4, fontSize: T.md, color: colors.text }, webNoOutline]}
      />
    </InsetField>
  );
}
