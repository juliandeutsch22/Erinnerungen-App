// GlassButton.tsx — die Knöpfe der App.
//
// primary   gefüllt, höchstens EINER je Ansicht
// secondary gerahmt, für alles daneben — auch für Endgültiges; dann trägt die
//           Beschriftung `tone="danger"`. Rot färbt nie die Fläche.
// size      md 48 px hoch, sm 44 px
import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { KnopfSchrift } from '@/components/Type';
import { hapticTap } from '@/lib/haptics';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

export type GlassButtonProps = {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
  variant?: 'primary' | 'secondary';
  size?: 'md' | 'sm';
  style?: StyleProp<ViewStyle>;
};

export function GlassButton({
  children,
  onPress,
  disabled = false,
  accessibilityLabel,
  variant = 'primary',
  size = 'md',
  style,
}: GlassButtonProps) {
  const colors = useColors();
  const voll = variant === 'primary';

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        if (disabled) return;
        hapticTap();
        onPress?.();
      }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: Spacing.sm,
          minHeight: size === 'md' ? 48 : 44,
          paddingVertical: Spacing.sm,
          paddingHorizontal: size === 'md' ? Spacing.lg : Spacing.md,
          borderRadius: R.md,
          borderWidth: 1,
          backgroundColor: voll ? colors.fill : colors.bg2,
          borderColor: voll ? colors.fill : colors.border2,
        },
        style,
        // Gesperrt bleibt lesbar: blasser, aber mit derselben Form.
        disabled ? { opacity: 0.45 } : null,
      ]}
    >
      <KnopfSchrift.Provider value={size === 'md'}>{children}</KnopfSchrift.Provider>
    </PressableScale>
  );
}
