// useToday.ts — die Uhr der Oberfläche.
//
// `const today = todayStr()` im Render sah richtig aus und war es nicht: der
// React Compiler merkt sich Aufrufe ohne Abhängigkeiten, und selbst ohne ihn
// zeichnet ein Bildschirm nach Mitternacht nicht neu, solange sich an den Daten
// nichts geändert hat. „Heute" zeigte dann gestern — auf dem Telefon nach einer
// Nacht im Hintergrund, im Browser in jedem offen gelassenen Tab.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { todayStr } from '@/lib/dates';

const MINUTE = 60_000;
const zuhoerer = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let abo: { remove: () => void } | null = null;

function ticken() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    ticken();
    for (const z of [...zuhoerer]) z();
  }, MINUTE - (Date.now() % MINUTE) + 20);
}

function abonnieren(z: () => void): () => void {
  zuhoerer.add(z);
  if (zuhoerer.size === 1) {
    ticken();
    // Im Hintergrund stehen die Timer still — beim Aufwachen sofort nachsehen.
    abo = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      ticken();
      for (const x of [...zuhoerer]) x();
    });
  }
  return () => {
    zuhoerer.delete(z);
    if (zuhoerer.size > 0) return;
    if (timer) clearTimeout(timer);
    timer = null;
    abo?.remove();
    abo = null;
  };
}

const heute = () => todayStr();
const minute = () => Math.floor(Date.now() / MINUTE);

/** Das heutige Datum ('YYYY-MM-DD') — zeichnet um Mitternacht neu. */
export function useToday(): string {
  return useSyncExternalStore(abonnieren, heute, heute);
}

/** Die aktuelle Zeit auf die Minute genau — zeichnet jede Minute neu. */
export function useNow(): Date {
  return new Date(useSyncExternalStore(abonnieren, minute, minute) * MINUTE);
}
