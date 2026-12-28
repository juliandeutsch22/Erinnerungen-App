// Seitenfahrt.web.tsx — Seitenwechsel im Browser: eine neue Seite rückt von rechts
// herein, beim Zurückgehen kommt die alte von links. Kurz und nur ein Stück Weg.
// Der Plan im Grund bleibt dabei stehen, es bewegt sich, was darauf liegt.
import { useIsFocused } from 'expo-router';
import React, { useLayoutEffect, useRef } from 'react';
import { View } from 'react-native';

import { FaehrtHerein, gehtZurueck, selbstBewegt } from '@/lib/fahrt';
import { auftritt, istReduziert } from '@/lib/gleiten';

const WEG = 22;
const HER_MS = 260;
const ZURUECK_MS = 220;
/** Diese Seiten sind nur der Ort für ein Fenster, und das fährt selbst. */
const NUR_FENSTER = /^(termin|aufgabe)\//;

/** Was beim Öffnen der App gleich da ist, rückt nicht herein: es kommt von nirgends. */
let offen = false;

/** Alles Sichtbare neben dem Grund. */
function teile(el: Element): HTMLElement[] {
  if (!(el instanceof HTMLElement) || el.offsetHeight === 0 || el.dataset.grund !== undefined) return [];
  // Hier liegt der Plan im Inhalt selbst (Screen.tsx): er bleibt, was darauf liegt, rückt.
  if (el.dataset.seite !== undefined) return [...(el.firstElementChild?.children ?? [])] as HTMLElement[];
  if (!el.querySelector('[data-grund]')) return [el];
  return [...el.children].flatMap(teile);
}

export function Seitenfahrt({ name, children }: { name: string; children: React.ReactNode }) {
  const ref = useRef<View>(null);
  const vorn = useIsFocused();
  const warVorn = useRef<boolean | null>(null);
  const faehrt = !NUR_FENSTER.test(name) && name !== '(tabs)';

  useLayoutEffect(() => {
    const zuvor = warVorn.current;
    warVorn.current = vorn;
    if (!offen) {
      setTimeout(() => (offen = true), 600);
      return;
    }
    if (!vorn || zuvor === true || istReduziert() || selbstBewegt()) return;
    const neu = zuvor === null;
    if (neu ? !faehrt : !gehtZurueck()) return;
    for (const el of teile(ref.current as unknown as HTMLElement)) {
      auftritt(el, neu ? { x: WEG, dauer: HER_MS } : { x: -WEG, dauer: ZURUECK_MS });
    }
  }, [vorn, faehrt]);

  return (
    <FaehrtHerein value={faehrt}>
      <View ref={ref} style={{ flex: 1 }}>{children}</View>
    </FaehrtHerein>
  );
}
