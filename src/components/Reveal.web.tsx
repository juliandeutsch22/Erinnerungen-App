// Reveal.web.tsx — ein Abschnitt tritt auf, gezeichnet vom Browser selbst.
//
// Er ist zugleich der Rahmen für Zeilen (Zeile.web.tsx): erst wenn er steht, geht
// Neues darin weich auf. Kommt die ganze Seite herein (Seitenfahrt.web.tsx),
// bewegt sich nur sie. `ruhig`: der Inhalt wechselt beim Tippen (Suche), da soll
// nichts auf- und zugehen.
import React, { useContext, useLayoutEffect, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { FaehrtHerein } from '@/lib/fahrt';
import { auftritt } from '@/lib/gleiten';

/** So lange gilt alles, was kommt, als Teil des Ladens. */
const STEHT_NACH_MS = 500;

export function Reveal({ children, delay = 0, distance = 8, ruhig = false, style }: { children: React.ReactNode; delay?: number; distance?: number; ruhig?: boolean; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<View>(null);
  const mitDerSeite = useContext(FaehrtHerein);
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement;
    if (!mitDerSeite) auftritt(el, { y: Math.min(distance, 8), dauer: 260, verzug: Math.min(delay, 200) * 0.6 });
    delete el.dataset.geht;
    const steht = ruhig ? undefined : setTimeout(() => (el.dataset.bereit = ''), STEHT_NACH_MS);
    return () => {
      clearTimeout(steht);
      el.dataset.geht = '';
    };
    // Einmal beim Auftritt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View ref={ref} style={style} {...({ dataSet: { fluss: '' } } as object)}>
      {children}
    </View>
  );
}
