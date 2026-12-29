// nachschub.ts — lange Listen kommen stückweise: zuerst, was man sieht, der Rest
// kurz bevor man hinrollt (components/Nachschub). 200 Notizen auf einmal
// aufzubauen kostete auf dem Telefon über eine Sekunde, in der nichts reagiert.
import { startTransition, useLayoutEffect, useState } from 'react';

/** Mehr als ein Bildschirm voll, auch am Schreibtisch. */
const ZUERST = 24;
const JE_MAL = 24;

let kommt = false;
/** Kommt gerade ein Stück nach? Dann bewegt sich darin nichts (Zeile.web.tsx). */
export const kommtNach = () => kommt;

/** `neu` beginnt von vorn, sobald es sich ändert (ein anderer Suchbegriff). */
export function useNachschub(gesamt: number, neu = ''): { zahl: number; mehr: (() => void) | null } {
  const [stand, setStand] = useState({ neu, zahl: ZUERST });
  if (stand.neu !== neu) setStand({ neu, zahl: ZUERST });
  const zahl = stand.neu === neu ? stand.zahl : ZUERST;
  // Kinder sind vor ihren Eltern an der Reihe: hier ist das Stück schon da.
  useLayoutEffect(() => {
    kommt = false;
    return () => void (kommt = false);
  }, [stand]);
  return {
    zahl,
    mehr:
      zahl < gesamt
        ? () => {
            kommt = true;
            // Ein Tippen dazwischen geht vor.
            startTransition(() => setStand((s) => ({ ...s, zahl: s.zahl + JE_MAL })));
          }
        : null,
  };
}

/** Die ersten `zahl` Einträge über mehrere Listen hinweg, der Reihe nach. */
export function aufteilen<T extends unknown[][]>(zahl: number, ...listen: T): T {
  let rest = zahl;
  return listen.map((l) => {
    const teil = l.length <= rest ? l : l.slice(0, Math.max(0, rest));
    rest -= teil.length;
    return teil;
  }) as T;
}
