// Appear.web.tsx — wie Appear.tsx, gezeichnet vom Browser selbst.
import React, { useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';

import type { AppearProps } from '@/components/Appear';
import { auftritt } from '@/lib/gleiten';
import { Dur } from '@/theme/motion.tokens';

export function Appear({ children, tx = 0, ty = 0, from = 1, duration = Dur.popover, skip = false, style }: AppearProps) {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    if (!skip) auftritt(ref.current as unknown as HTMLElement, { x: tx, y: ty, von: from, dauer: duration });
    // Einmal beim Auftritt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <View ref={ref} style={style}>{children}</View>;
}
