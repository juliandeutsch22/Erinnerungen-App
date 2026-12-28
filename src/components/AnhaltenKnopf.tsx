// AnhaltenKnopf.tsx — der leise Ausweg, während der Assistent arbeitet.
import React from 'react';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { hapticSelect } from '@/lib/haptics';

export function AnhaltenKnopf({ onAnhalten }: { onAnhalten: () => void }) {
  return (
    <PressableScale
      accessibilityLabel="Assistent anhalten"
      onPress={() => {
        hapticSelect();
        onAnhalten();
      }}
      style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'center' }}
    >
      <Type variant="label" tone="teal">Abbrechen</Type>
    </PressableScale>
  );
}
