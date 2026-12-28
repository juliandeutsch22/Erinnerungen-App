// DisclosureChevron.tsx — Auf/Zu-Pfeil, der beim Öffnen weich um 90° dreht
// (statt hart zwischen zwei Icons zu springen). Reduced-Motion → sofort.
import { ChevronRight } from 'lucide-react-native';
import React from 'react';

import { Gleitet } from '@/components/Gleitet';

export function DisclosureChevron({
  open,
  size = 16,
  color,
  strokeWidth = 2,
}: {
  open: boolean;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  return (
    <Gleitet dreh={open ? 90 : 0}>
      <ChevronRight size={size} color={color} strokeWidth={strokeWidth} />
    </Gleitet>
  );
}
