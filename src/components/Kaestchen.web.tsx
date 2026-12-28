// Kaestchen.web.tsx — wie Kaestchen.tsx: die Fläche füllt sich, dann zeichnet sich
// der Haken von links nach rechts. CSS-Übergänge, also jederzeit umkehrbar.
import React from 'react';

import { AUS } from '@/lib/gleiten';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';
import { R } from '@/theme/theme.tokens';

export function Kaestchen({ an, groesse = 18 }: { an: boolean; groesse?: number }) {
  const colors = useColors();
  const reduced = useReducedMotion();
  const dauer = (ms: number) => (reduced ? '0ms' : `${ms}ms`);
  return (
    <div
      aria-hidden
      style={{
        boxSizing: 'border-box',
        flex: 'none',
        width: groesse,
        height: groesse,
        borderRadius: R.xs,
        border: `1.5px solid ${an ? colors.fill : colors.border3}`,
        backgroundColor: an ? colors.fill : colors.bg2,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: `background-color ${dauer(140)} ${AUS}, border-color ${dauer(140)} ${AUS}`,
      }}
    >
      <svg width={Math.round(groesse * 0.64)} height={Math.round(groesse * 0.64)} viewBox="0 0 24 24" fill="none" stroke={colors.auf} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M4 12.5 9 17.5 20 6.5"
          pathLength={1}
          strokeDasharray={1}
          style={{
            strokeDashoffset: an ? 0 : 1,
            opacity: an ? 1 : 0,
            // Hinein: erst die Fläche, dann der Strich. Heraus: gleich weg.
            transition: an
              ? `stroke-dashoffset ${dauer(220)} ${AUS} ${dauer(50)}, opacity 0ms linear ${dauer(50)}`
              : `stroke-dashoffset 0ms linear ${dauer(100)}, opacity ${dauer(100)} linear`,
          }}
        />
      </svg>
    </div>
  );
}
