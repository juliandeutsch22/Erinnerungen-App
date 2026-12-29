// Nachschub.tsx — steht am Ende einer Liste, die stückweise kommt (lib/nachschub).
// Am iPhone kommt der Rest gleich nach dem ersten Bild, im Browser beim Hinrollen
// (Nachschub.web.tsx).
import { useEffect } from 'react';

/** `mehr` holt das nächste Stück; null, wenn alles da ist. */
export function Nachschub({ mehr }: { mehr: (() => void) | null }) {
  useEffect(() => {
    if (!mehr) return undefined;
    const t = setTimeout(mehr, 30);
    return () => clearTimeout(t);
  });
  return null;
}
