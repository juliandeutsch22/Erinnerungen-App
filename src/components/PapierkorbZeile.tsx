// PapierkorbZeile.tsx — etwas Gelöschtes: Tippen holt es zurück, nach links wischen
// löscht endgültig.
import { Trash2 } from 'lucide-react-native';
import React from 'react';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { Wischzeile } from '@/components/Wischzeile';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { Spacing } from '@/theme/theme.tokens';

export function PapierkorbZeile({
  title,
  sub,
  onRestore,
  onDeleteForever,
}: {
  title: string;
  sub: string;
  onRestore: () => void;
  onDeleteForever: () => void;
}) {
  return (
    <Wischzeile
      nachLinks={{
        label: 'Endgültig',
        Icon: Trash2,
        gefahr: true,
        entfernt: true,
        onAktion: () => {
          hapticSelect();
          onDeleteForever();
        },
      }}
    >
      <PressableScale
        accessibilityLabel={`„${title}" wiederherstellen`}
        onPress={() => {
          hapticSuccess();
          onRestore();
        }}
        pressedScale={0.99}
        style={{ paddingVertical: Spacing.sm, gap: 2, backgroundColor: 'transparent' }}
      >
        <Type variant="body" tone="text2" numberOfLines={1}>{title}</Type>
        <Type variant="caption" tone="text3" tabular>{sub}</Type>
      </PressableScale>
    </Wischzeile>
  );
}
