// PopIn.web.tsx — wie PopIn.tsx, gezeichnet vom Browser selbst. Der Abgang ist
// kürzer als der Auftritt: hier entscheidet niemand mehr etwas.
import React, { useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';

import type { PopInProps } from '@/components/PopIn';
import { auftritt, AUS, istReduziert } from '@/lib/gleiten';
import { Dur } from '@/theme/motion.tokens';

export function PopIn({ children, von = 0.9, ty = 0, sichtbar = true, onWeg }: PopInProps) {
  const ref = useRef<View>(null);
  const weg = useRef(onWeg);
  useLayoutEffect(() => {
    weg.current = onWeg;
  });
  const ab = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement;
    if (sichtbar) {
      ab.current?.cancel();
      ab.current = null;
      auftritt(el, { y: ty, von, dauer: Dur.popover });
      return;
    }
    const ruhig = istReduziert();
    ab.current = el.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: ruhig ? 'none' : `translateY(${ty * 0.6}px) scale(${1 - (1 - von) * 0.6})` }],
      { duration: ruhig ? 90 : 140, easing: AUS, fill: 'forwards' },
    );
    ab.current.onfinish = () => weg.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sichtbar]);
  return <View ref={ref}>{children}</View>;
}
