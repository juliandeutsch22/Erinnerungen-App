// Zeile.tsx — was in einer Liste kommt und geht (iPhone). Die Fassung für den
// Browser (Zeile.web.tsx) lässt den Platz weich auf- und zugehen. Hier steht die
// Zeile einfach da: die Layout-Bewegungen von reanimated greifen tief in die
// native Schicht, und ein Absturz dort wäre ohne Gerät nicht zu finden.
import React, { useState } from 'react';
import { View } from 'react-native';

import { Appear } from '@/components/Appear';

export type ZeileProps = {
  children: React.ReactNode;
  /** So lange bleibt sie beim Gehen noch stehen (ms) — der Haken soll zu sehen sein. */
  haelt?: number;
};

export function Zeile({ children }: ZeileProps) {
  return <View>{children}</View>;
}

/** Ein Bereich, der sich auf Tippen öffnet. War er von Anfang an offen, steht er da. */
export function Klapp({ offen, children }: { offen: boolean; children: React.ReactNode }) {
  const [warZu, setWarZu] = useState(!offen);
  if (!offen && !warZu) setWarZu(true);
  if (!offen) return null;
  return <Appear ty={-6} skip={!warZu}>{children}</Appear>;
}
