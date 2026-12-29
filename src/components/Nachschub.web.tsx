// Nachschub.web.tsx — holt das nächste Stück einer Liste, lange bevor ihr Ende ins
// Bild kommt. Schnittstelle in Nachschub.tsx.
import React, { useEffect, useRef } from 'react';

import { rollerVon } from '@/lib/tastatur';

/** So weit im Voraus: auch ein kräftiger Wisch soll nicht ins Leere rollen. */
const VORAUS_PX = 1600;

export function Nachschub({ mehr }: { mehr: (() => void) | null }) {
  const ref = useRef<HTMLDivElement>(null);
  // Nach jedem Stück neu: solange das Ende nah bleibt, meldete der Wächter nichts mehr.
  useEffect(() => {
    if (!mehr) return undefined;
    const w = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && mehr(), { root: rollerVon(ref.current), rootMargin: `0px 0px ${VORAUS_PX}px 0px` });
    w.observe(ref.current!);
    return () => w.disconnect();
  }, [mehr]);
  return mehr ? <div ref={ref} aria-hidden style={{ height: 1 }} /> : null;
}
