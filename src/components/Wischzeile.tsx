// Wischzeile.tsx — Wischen an einer Zeile (iPhone). Schnittstelle in
// wischTypen.ts, die Fassung für den Browser in Wischzeile.web.tsx.
//
// Die Zeile folgt dem Finger eins zu eins (friction 1). Ab der Schwelle füllt
// sich die Aktionsfläche; beim Loslassen gilt sie, und die Zeile gleitet zurück.
import React, { useRef } from 'react';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { SwipeActionSlide } from '@/components/SwipeActionSlide';
import type { WischzeileProps } from '@/components/wischTypen';

/** Ab hier gilt die Aktion beim Loslassen. */
const SCHWELLE = 76;

export function Wischzeile({ nachRechts, nachLinks, children }: WischzeileProps) {
  const ref = useRef<SwipeableMethods>(null);
  return (
    <ReanimatedSwipeable
      ref={ref}
      enabled={!!nachRechts || !!nachLinks}
      friction={1}
      leftThreshold={SCHWELLE}
      rightThreshold={SCHWELLE}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={
        nachRechts ? (_p, weg) => <SwipeActionSlide side="left" aktion={nachRechts} schwelle={SCHWELLE} translation={weg} /> : undefined
      }
      renderRightActions={
        nachLinks ? (_p, weg) => <SwipeActionSlide side="right" aktion={nachLinks} schwelle={SCHWELLE} translation={weg} /> : undefined
      }
      onSwipeableWillOpen={(richtung) => {
        ref.current?.close();
        // richtung = Bewegung der Zeile: 'right' = nach rechts gewischt.
        (richtung === 'right' ? nachRechts : nachLinks)?.onAktion();
      }}
    >
      {children}
    </ReanimatedSwipeable>
  );
}
