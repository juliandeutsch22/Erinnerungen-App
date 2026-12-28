// Kaestchen.tsx — das Zeichen für „gewählt" und „erledigt": eckig, nie rund.
// Nur das Bild; antippbar ist die Zeile oder der Knopf darum herum.
import { Check } from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

import { useColors } from '@/theme/ThemeProvider';
import { R } from '@/theme/theme.tokens';

export function Kaestchen({ an, groesse = 18 }: { an: boolean; groesse?: number }) {
  const colors = useColors();
  return (
    <View
      style={{
        width: groesse,
        height: groesse,
        borderRadius: R.xs,
        borderWidth: 1.5,
        borderColor: an ? colors.fill : colors.border3,
        backgroundColor: an ? colors.fill : colors.bg2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {an && <Check size={groesse - 6} color={colors.auf} strokeWidth={3} />}
    </View>
  );
}
