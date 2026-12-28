// nachOben.ts — ein Tipp auf den Bereich, in dem man schon steht, rollt nach oben.
// Die Fußinsel erledigt das über die Navigation selbst; die Seitenleiste steht
// außerhalb davon und ruft hier.
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';

const hoerer = new Set<() => void>();

export function nachOben(): void {
  hoerer.forEach((f) => f());
}

export function useNachOben(rollen: () => void): void {
  const vorn = useIsFocused();
  useEffect(() => {
    if (!vorn) return undefined;
    hoerer.add(rollen);
    return () => {
      hoerer.delete(rollen);
    };
  });
}
