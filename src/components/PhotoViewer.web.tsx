// PhotoViewer.web.tsx — wie PhotoViewer.tsx, für den Browser.
//
// Eigene Fassung, weil react-native-web beim Rollen weder den Anfang setzt noch das
// Ende meldet: es stand immer das erste Foto da, und „Löschen“ meinte ein anderes.
// Geblättert wird mit dem Einrasten des Browsers, dazu mit Pfeiltasten und, wo Platz
// ist, mit Knöpfen. Nach unten ziehen schließt, zwei Finger vergrößern.
import { CalendarDays, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PressableScale } from '@/components/PressableScale';
import type { PhotoViewerProps } from '@/components/PhotoViewer';
import { useStoredUri } from '@/components/StoredImage';
import { Type } from '@/components/Type';
import { UndoBar } from '@/components/UndoBar';
import { stelleAbbild } from '@/lib/fensterfahrt';
import { istReduziert, KURVE } from '@/lib/gleiten';
import { hapticSelect } from '@/lib/haptics';
import { useSheetTor } from '@/lib/sheetPresence';
import { useBreit } from '@/theme/layout';
import { darkColors, R, Spacing } from '@/theme/theme.tokens';

const WEG_AB_PX = 120;
const WEG_AB_TEMPO = 0.6; // px je ms

export function PhotoViewer(props: PhotoViewerProps) {
  const darfZeigen = useSheetTor(true);
  if (!darfZeigen || props.photos.length === 0) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={props.onClose}>
      <Flaeche {...props} />
    </Modal>
  );
}

function Flaeche({ photos, index, onClose, onDelete, onTermin }: PhotoViewerProps) {
  const insets = useSafeAreaInsets();
  const breit = useBreit();
  const grund = useRef<HTMLDivElement>(null);
  const reihe = useRef<HTMLDivElement>(null);
  const [stelle, setStelle] = useState(index);
  // Gemerkt wird, WELCHES Foto gemeint ist: beim Weiterblättern gilt die Frage nicht mehr.
  const [fragt, setFragt] = useState<string | null>(null);
  // Nach dem Löschen des letzten steht das davor da.
  const aktuell = Math.max(0, Math.min(stelle, photos.length - 1));
  const photo = photos[aktuell];
  const confirm = fragt === photo.id;

  const schliesse = useRef(onClose);
  useEffect(() => {
    schliesse.current = onClose;
  });
  const zu = useCallback(() => schliesse.current(), []);

  useLayoutEffect(() => {
    const g = grund.current!;
    const r = reihe.current!;
    r.scrollLeft = index * r.clientWidth;
    g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'linear' });
    return () => {
      const deckt = getComputedStyle(g).opacity;
      const zug = r.style.transform || 'none';
      const abbild = stelleAbbild(g);
      if (!abbild) return;
      const bild = abbild.querySelector<HTMLElement>('[data-reihe]')!;
      const lauf = { duration: istReduziert() ? 120 : 200, fill: 'forwards' as const };
      if (zug !== 'none' && !istReduziert()) bild.animate([{ transform: zug }, { transform: 'translateY(60%)' }], { ...lauf, easing: KURVE });
      abbild.animate([{ opacity: deckt }, { opacity: 0 }], { ...lauf, easing: 'linear' }).onfinish = () => abbild.remove();
    };
    // Einmal beim Öffnen; danach führt der Finger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const blaettere = useCallback((um: number) => {
    const r = reihe.current!;
    const ziel = Math.max(0, Math.min(Math.round(r.scrollLeft / r.clientWidth) + um, r.childElementCount - 1));
    r.scrollTo({ left: ziel * r.clientWidth, behavior: istReduziert() ? 'instant' : 'smooth' });
  }, []);

  useEffect(() => {
    const r = reihe.current!;
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') blaettere(-1);
      else if (e.key === 'ArrowRight') blaettere(1);
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', taste);
    // Dreht jemand das Telefon, bleibt dasselbe Foto stehen.
    let breite = r.clientWidth;
    const groesse = new ResizeObserver(() => {
      if (r.clientWidth === breite) return;
      const seite = Math.round(r.scrollLeft / breite);
      breite = r.clientWidth;
      r.scrollLeft = seite * breite;
    });
    groesse.observe(r);
    return () => {
      document.removeEventListener('keydown', taste);
      groesse.disconnect();
    };
  }, [blaettere]);

  // Finger: erst die Richtung entscheidet, wem die Bewegung gehört. Quer rollt der Browser.
  useEffect(() => {
    const g = grund.current!;
    const r = reihe.current!;
    let start: { x: number; y: number; t: number; was: 'offen' | 'zieht' | 'rollt' } | null = null;
    let weit: { abstand: number; bild: HTMLElement } | null = null;
    let dy = 0;
    const abstand = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const zurueck = () => {
      if (dy > 0 && !istReduziert()) {
        r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 260, easing: KURVE });
        g.animate([{ backgroundColor: g.style.backgroundColor }, { backgroundColor: '#000' }], { duration: 260, easing: 'linear' });
      }
      dy = 0;
      r.style.transform = '';
      g.style.backgroundColor = '#000';
    };
    const ab = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        zurueck();
        start = null;
        const bild = r.children[Math.round(r.scrollLeft / r.clientWidth)]?.querySelector('img');
        if (bild) {
          const rand = bild.getBoundingClientRect();
          bild.style.transformOrigin = `${(e.touches[0].clientX + e.touches[1].clientX) / 2 - rand.left}px ${(e.touches[0].clientY + e.touches[1].clientY) / 2 - rand.top}px`;
          weit = { abstand: abstand(e), bild };
        }
        e.preventDefault();
        return;
      }
      if (e.touches.length === 1) start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp, was: 'offen' };
    };
    const bewegt = (e: TouchEvent) => {
      if (weit && e.touches.length === 2) {
        e.preventDefault();
        weit.bild.style.transform = `scale(${Math.min(4, Math.max(1, abstand(e) / weit.abstand))})`;
        return;
      }
      if (!start || e.touches.length !== 1) return;
      const quer = Math.abs(e.touches[0].clientX - start.x);
      const runter = e.touches[0].clientY - start.y;
      if (start.was === 'offen') {
        if (Math.max(quer, Math.abs(runter)) < 10) return;
        start.was = runter > quer * 1.2 ? 'zieht' : 'rollt';
        // Ab hier gezählt, sonst hüpfte das Bild.
        if (start.was === 'zieht') start.y = e.touches[0].clientY;
      }
      if (start.was !== 'zieht') return;
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, e.touches[0].clientY - start.y);
      r.style.transform = `translateY(${dy}px)`;
      g.style.backgroundColor = `rgba(0, 0, 0, ${Math.max(0.35, 1 - dy / 500)})`;
    };
    const auf = (e: TouchEvent) => {
      if (weit) {
        const { bild } = weit;
        weit = null;
        if (!istReduziert()) bild.animate([{ transform: bild.style.transform || 'none' }, { transform: 'scale(1)' }], { duration: 260, easing: KURVE });
        bild.style.transform = '';
        return;
      }
      const s = start;
      start = null;
      if (s?.was !== 'zieht') return;
      if (e.type === 'touchend' && (dy > WEG_AB_PX || (dy > 30 && dy / (e.timeStamp - s.t) > WEG_AB_TEMPO))) zu();
      else zurueck();
    };
    g.addEventListener('touchstart', ab, { passive: false });
    g.addEventListener('touchmove', bewegt, { passive: false });
    g.addEventListener('touchend', auf);
    g.addEventListener('touchcancel', auf);
    return () => {
      g.removeEventListener('touchstart', ab);
      g.removeEventListener('touchmove', bewegt);
      g.removeEventListener('touchend', auf);
      g.removeEventListener('touchcancel', auf);
    };
  }, [zu]);

  const oben = `calc(${insets.top}px + ${Spacing.sm}px)`;
  const pfeil = { position: 'absolute', top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' } as const;

  return (
    <div ref={grund} data-eigene-geste="" style={{ position: 'fixed', inset: 0, backgroundColor: '#000' }}>
      <style>{'[data-reihe]::-webkit-scrollbar{display:none}'}</style>
      <div
        ref={reihe}
        data-reihe=""
        onScroll={(e) => {
          const r = e.currentTarget;
          const neu = Math.round(r.scrollLeft / r.clientWidth);
          if (neu === stelle) return;
          setStelle(neu);
          setFragt(null);
        }}
        style={{ position: 'absolute', inset: 0, display: 'flex', overflowX: 'auto', overflowY: 'hidden', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', touchAction: 'pan-x', overscrollBehavior: 'contain' }}
      >
        {photos.map((p, i) => (
          <div key={p.id} onClick={zu} style={{ flex: '0 0 100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', scrollSnapAlign: 'start', scrollSnapStop: 'always' }}>
            <Bild uri={p.uri} name={`Foto ${i + 1} von ${photos.length}`} />
          </div>
        ))}
      </div>

      {onTermin && (
        <PressableScale accessibilityLabel="Termin zu diesem Foto öffnen" onPress={() => onTermin(photo)} style={{ position: 'absolute', top: oben as never, left: Spacing.lg, padding: Spacing.sm }}>
          <CalendarDays size={24} color="#FFFFFF" strokeWidth={2} />
        </PressableScale>
      )}
      <PressableScale accessibilityLabel="Schließen" onPress={zu} style={{ position: 'absolute', top: oben as never, right: Spacing.lg, padding: Spacing.sm }}>
        <X size={26} color="#FFFFFF" strokeWidth={2} />
      </PressableScale>

      {photos.length > 1 && (
        <View pointerEvents="none" style={{ position: 'absolute', top: oben as never, left: 0, right: 0, alignItems: 'center', paddingTop: Spacing.sm }}>
          <Type variant="label" style={{ color: 'rgba(255,255,255,0.85)' }} tabular>{aktuell + 1} / {photos.length}</Type>
        </View>
      )}
      {breit && aktuell > 0 && (
        <PressableScale accessibilityLabel="Voriges Foto" onPress={() => blaettere(-1)} style={{ ...pfeil, left: Spacing.lg }}>
          <ChevronLeft size={24} color="#FFFFFF" strokeWidth={2} />
        </PressableScale>
      )}
      {breit && aktuell < photos.length - 1 && (
        <PressableScale accessibilityLabel="Nächstes Foto" onPress={() => blaettere(1)} style={{ ...pfeil, right: Spacing.lg }}>
          <ChevronRight size={24} color="#FFFFFF" strokeWidth={2} />
        </PressableScale>
      )}

      <div style={{ position: 'absolute', left: Spacing.lg, right: Spacing.lg, bottom: insets.bottom + Spacing.lg + 44 }}><UndoBar imFenster /></div>

      {onDelete && (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + Spacing.lg, alignItems: 'center' }}>
          <PressableScale
            accessibilityLabel={confirm ? 'Endgültig löschen' : 'Foto löschen'}
            onPress={() => {
              hapticSelect();
              if (!confirm) return setFragt(photo.id);
              setFragt(null);
              onDelete(photo);
              if (photos.length <= 1) zu();
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, minHeight: 44, paddingHorizontal: Spacing.lg, borderRadius: R.md, backgroundColor: confirm ? darkColors.fill : 'rgba(255,255,255,0.14)' }}
          >
            <Trash2 size={16} color="#FFFFFF" strokeWidth={2} />
            <Type variant="label" style={{ color: '#FFFFFF' }}>{confirm ? 'Wirklich löschen?' : 'Löschen'}</Type>
          </PressableScale>
        </View>
      )}
    </div>
  );
}

function Bild({ uri, name }: { uri: string; name: string }) {
  const url = useStoredUri(uri);
  return url ? <img src={url} alt={name} draggable={false} style={{ width: '100%', height: '80%', objectFit: 'contain', WebkitTouchCallout: 'none', userSelect: 'none' }} /> : null;
}
