// Wischzeile.web.tsx — Wischen an einer Zeile im Browser. Schnittstelle in
// wischTypen.ts, die Fassung fürs iPhone in Wischzeile.tsx.
//
// Zeile und Aktion hängen aneinander und folgen dem Finger eins zu eins. Je Bild
// ändert sich nur `transform`, ohne React. Steht die Beschriftung ganz da, füllt
// sich die Fläche: ab hier gilt die Aktion beim Loslassen. Davor gleitet die
// Zeile zurück. Senkrechtes Rollen bleibt beim Browser (`touch-action: pan-y`).
import React, { useEffect, useRef } from 'react';

import type { WischAktion, WischzeileProps } from '@/components/wischTypen';
import { istReduziert, KURVE } from '@/lib/gleiten';
import { Schrift } from '@/theme/schrift';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing, T } from '@/theme/theme.tokens';

const ABSICHT = 8;
/** Abstand zwischen Zeile und Aktion. */
const FUGE = 12;
const ZURUECK_MS = 340;

export function Wischzeile({ nachRechts, nachLinks, children }: WischzeileProps) {
  const rahmen = useRef<HTMLDivElement>(null);
  const zeile = useRef<HTMLDivElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const rechts = useRef<HTMLDivElement>(null);
  const aktionen = useRef({ nachRechts, nachLinks });
  useEffect(() => {
    aktionen.current = { nachRechts, nachLinks };
  });
  const gezogen = useRef(false);

  useEffect(() => {
    const r = rahmen.current!;
    const z = zeile.current!;
    let start: { id: number; x: number; y: number; quer: boolean } | null = null;
    let x = 0;
    let scharf = false;
    let fertig: ReturnType<typeof setTimeout> | undefined;

    const seite = (wert: number) => (wert > 0 ? { aktion: aktionen.current.nachRechts, el: links.current } : { aktion: aktionen.current.nachLinks, el: rechts.current });

    const stelle = (wert: number) => {
      x = wert;
      z.style.transform = wert === 0 ? '' : `translateX(${wert}px)`;
      for (const el of [links.current, rechts.current]) {
        if (!el) continue;
        const aktiv = wert !== 0 && el === seite(wert).el;
        el.style.opacity = aktiv ? String(Math.min(1, Math.abs(wert) / 20)) : '0';
        const jetzt = aktiv && Math.abs(wert) >= schwelle(el);
        el.toggleAttribute('data-scharf', jetzt);
        if (aktiv) scharf = jetzt;
      }
      if (wert === 0) scharf = false;
    };
    const zurueck = () => {
      const von = z.style.transform;
      if (!von) return;
      const el = seite(x).el;
      stelle(0);
      if (istReduziert()) return;
      z.animate([{ transform: von }, { transform: 'translateX(0)' }], { duration: ZURUECK_MS, easing: KURVE });
      el?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ZURUECK_MS, easing: 'ease-in' });
    };
    const hinaus = (aktion: WischAktion) => {
      const ziel = Math.sign(x) * (r.offsetWidth + 2 * Spacing.lg);
      const dauer = istReduziert() ? 0 : 200;
      const lauf = { duration: dauer, easing: 'cubic-bezier(0.32, 0.4, 0.6, 1)', fill: 'forwards' as const };
      const weg = z.animate([{ transform: `translateX(${x}px)` }, { transform: `translateX(${ziel}px)` }], lauf);
      const zu = r.animate(
        [{ height: `${r.offsetHeight}px` }, { height: '0px' }],
        { duration: dauer, delay: dauer * 0.7, easing: KURVE, fill: 'forwards' },
      );
      r.style.pointerEvents = 'none';
      fertig = setTimeout(() => {
        aktion.onAktion();
        // Bleibt die Zeile doch (Speichern gescheitert), steht sie wieder da.
        fertig = setTimeout(() => {
          weg.cancel();
          zu.cancel();
          r.style.pointerEvents = '';
          stelle(0);
        }, 700);
      }, dauer * 1.7);
    };

    const ab = (e: PointerEvent) => {
      gezogen.current = false;
      if (!e.isPrimary || e.button !== 0 || start) return;
      if (!aktionen.current.nachRechts && !aktionen.current.nachLinks) return;
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, quer: false };
    };
    const bewegt = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!start.quer) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < ABSICHT) return;
        if (Math.abs(dx) <= Math.abs(dy)) {
          start = null;
          return;
        }
        start.quer = true;
        start.x = e.clientX; // ab hier, sonst hüpfte die Zeile
        gezogen.current = true;
        r.setPointerCapture(e.pointerId);
        window.getSelection()?.removeAllRanges();
        return;
      }
      // Ohne Aktion auf dieser Seite gibt die Zeile nur ein wenig nach.
      stelle(seite(dx).aktion ? dx : dx * 0.12);
    };
    const auf = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const quer = start.quer;
      start = null;
      if (!quer) return;
      const { aktion } = seite(x);
      if (!scharf || !aktion) return zurueck();
      if (aktion.entfernt) return hinaus(aktion);
      zurueck();
      aktion.onAktion();
    };
    const abbruch = () => {
      if (start?.quer) zurueck();
      start = null;
    };
    const keineAuswahl = (e: Event) => {
      if (start?.quer) e.preventDefault();
    };
    r.addEventListener('pointerdown', ab);
    r.addEventListener('pointermove', bewegt);
    r.addEventListener('pointerup', auf);
    r.addEventListener('pointercancel', abbruch);
    r.addEventListener('selectstart', keineAuswahl);
    r.addEventListener('dragstart', keineAuswahl);
    return () => {
      clearTimeout(fertig);
      r.removeEventListener('pointerdown', ab);
      r.removeEventListener('pointermove', bewegt);
      r.removeEventListener('pointerup', auf);
      r.removeEventListener('pointercancel', abbruch);
      r.removeEventListener('selectstart', keineAuswahl);
      r.removeEventListener('dragstart', keineAuswahl);
    };
  }, []);

  return (
    <div
      ref={rahmen}
      data-eigene-geste=""
      // Der Klick nach einem Wischen öffnete sonst die Zeile.
      onClickCapture={(e) => {
        if (!gezogen.current) return;
        gezogen.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{ position: 'relative', touchAction: 'pan-y', display: 'flex', flexDirection: 'column' }}
    >
      <div ref={zeile} style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
        {children}
        {nachRechts && <Flaeche ref={links} aktion={nachRechts} seite="links" />}
        {nachLinks && <Flaeche ref={rechts} aktion={nachLinks} seite="rechts" />}
      </div>
    </div>
  );
}

/** So weit muss die Zeile gezogen sein, bis die Beschriftung ganz zu sehen ist. */
function schwelle(flaeche: HTMLElement): number {
  return (flaeche.firstElementChild as HTMLElement).offsetWidth + FUGE;
}

/** Hängt an der Kante der Zeile und reicht bis zum Rand des Blatts, der sie schneidet. */
function Flaeche({ ref, aktion, seite }: { ref: React.Ref<HTMLDivElement>; aktion: WischAktion; seite: 'links' | 'rechts' }) {
  const colors = useColors();
  const { Icon, label, gefahr } = aktion;
  const l = seite === 'links';
  return (
    <div
      ref={ref}
      aria-hidden
      className="wisch-flaeche"
      style={{
        position: 'absolute',
        top: 2,
        bottom: 2,
        [l ? 'right' : 'left']: `calc(100% + ${FUGE}px)`,
        width: `calc(100% + ${3 * Spacing.lg}px)`,
        display: 'flex',
        justifyContent: l ? 'flex-end' : 'flex-start',
        borderRadius: R.md,
        opacity: 0,
        pointerEvents: 'none',
        // Ruhe und „gilt beim Loslassen" (public/index.html).
        ['--ruhe' as string]: colors.auswahl,
        ['--ruhe-text' as string]: gefahr ? colors.danger : colors.teal,
        ['--scharf' as string]: colors.fill,
        ['--scharf-text' as string]: colors.auf,
      }}
    >
      <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, minWidth: 80, padding: '0 14px', boxSizing: 'border-box', whiteSpace: 'nowrap', fontFamily: Schrift.mittel, fontSize: T.xs, lineHeight: '16px' }}>
        <Icon size={18} color="currentColor" strokeWidth={2} />
        {label}
      </div>
    </div>
  );
}
