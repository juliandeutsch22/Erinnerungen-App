// insBild.web.ts — holt den Anfang einer Karte zurück ins Bild. Klappt in ihr eine
// lange Maske zu, läge das Ergebnis sonst oberhalb des Bildschirms, und man sähe
// etwas ganz anderes als das, was man gerade getan hat.
import type { RefObject } from 'react';
import type { View } from 'react-native';

const RAND = 24;

export function insBild(ref: RefObject<View | null>): void {
  // Erst nach dem Zuklappen: vorher stimmt die Lage noch nicht.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const el = ref.current as unknown as HTMLElement | null;
      if (!el || el.getBoundingClientRect().top >= RAND) return;
      el.style.scrollMarginTop = `calc(var(--rand-oben, 0px) + ${RAND}px)`;
      el.scrollIntoView({ block: 'start' });
    }),
  );
}
