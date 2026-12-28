// TaskCheck.tsx — das Kästchen zum Abhaken, mit Druckpunkt und Erfolgs-Haptik.
import React from 'react';

import { Kaestchen } from '@/components/Kaestchen';
import { PressableScale } from '@/components/PressableScale';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';

export function TaskCheck({
  checked,
  onToggle,
  accessibilityLabel,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  accessibilityLabel: string;
}) {
  return (
    <PressableScale
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        const next = !checked;
        if (next) hapticSuccess();
        else hapticSelect();
        onToggle(next);
      }}
      pressedScale={0.88}
      // Großzügige Trefferfläche (44 px) um das 24-px-Kästchen.
      style={{ padding: 10, margin: -10 }}
    >
      <Kaestchen an={checked} groesse={24} />
    </PressableScale>
  );
}
