// BottomSheet.web.tsx — das Fenster von unten im Browser. Gleiche Schnittstelle
// wie BottomSheet.tsx (iPhone), aber eigene Bewegung:
//
//  · Der Schleier blendet, nur das Blatt fährt. Das Modal von react-native-web
//    schöbe beides gemeinsam hoch und ließe es beim Schließen einfach weg.
//  · Beim Schließen ist das Fenster für React schon fort. Hinaus fährt ein
//    Abbild davon — so muss kein Aufrufer auf eine Bewegung warten.
//  · Das Blatt reicht unter die Tastatur (`--tastatur`, siehe tastatur.web.ts).
//    Zwischen Fenster und Tastatur kann deshalb nie eine Lücke stehen.
//  · Gezogen wird am Kopf und am Inhalt, solange der ganz oben steht. Jedes
//    Bild setzt nur `transform`, React bleibt außen vor.
import { X } from 'lucide-react-native';
import React, { useLayoutEffect, useRef } from 'react';
import { Keyboard, Modal } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { UndoBar } from '@/components/UndoBar';
import { blattLoesen } from '@/lib/blatthoehe';
import { fahreHerein, fahreHinaus, stelleAbbild } from '@/lib/fensterfahrt';
import { gleite, istReduziert, KURVE } from '@/lib/gleiten';
import { useSheetTor } from '@/lib/sheetPresence';
import { MAX_CONTENT_WIDTH } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

type Props = {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** Fixer Bereich unter dem Scroll-Inhalt (Primär-Button) — scrollt nie weg. */
  footer?: React.ReactNode;
};

/** Ab dieser Zieh-Distanz (oder mit Schwung) schließt das Fenster. */
const SCHLIESST_AB = 110;
const SCHWUNG = 0.55; // px je ms
const ABSICHT = 8;
/** Darüber bleibt die Seite dahinter zu sehen. */
const LUFT_OBEN = 16;

export function BottomSheet(props: Props) {
  const darfZeigen = useSheetTor(props.visible);
  const close = () => {
    Keyboard.dismiss();
    props.onClose();
  };
  return (
    <Modal visible={darfZeigen} transparent animationType="none" onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Blatt {...props} onClose={close} />
      </GestureHandlerRootView>
    </Modal>
  );
}

function Blatt({ onClose, title, children, footer }: Props) {
  const colors = useColors();
  const huelle = useRef<HTMLDivElement>(null);
  const schleier = useRef<HTMLDivElement>(null);
  const blatt = useRef<HTMLDivElement>(null);
  const kopf = useRef<HTMLDivElement>(null);
  const inhalt = useRef<HTMLDivElement>(null);
  const fuss = useRef<HTMLDivElement>(null);
  const sockel = useRef<HTMLDivElement>(null);
  const schliessen = useRef(onClose);
  useLayoutEffect(() => {
    schliessen.current = onClose;
  });

  useLayoutEffect(() => {
    const h = huelle.current!;
    const s = schleier.current!;
    const b = blatt.current!;
    s.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    fahreHerein(b);
    const zug = ziehbar(b, s, kopf.current!, inhalt.current!, () => schliessen.current());

    // Ändert sich die Höhe (Tastatur, ein Feld klappt auf), gleiten Oberkante
    // und Fuß an ihre neue Stelle, statt zu springen.
    let hoehe = b.offsetHeight;
    let unten = sockel.current!.offsetHeight;
    let schirm = window.innerHeight;
    const waechter = new ResizeObserver(() => {
      const tastatur = !!sockel.current && sockel.current.offsetHeight !== unten;
      if (tastatur) blattLoesen(b);
      const gewachsen = b.offsetHeight - hoehe;
      const gehoben = sockel.current ? sockel.current.offsetHeight - unten : 0;
      const gedreht = window.innerHeight !== schirm;
      hoehe += gewachsen;
      unten += gehoben;
      schirm = window.innerHeight;
      // Eine Zeile oder ein Klappbereich (Zeile.web.tsx) bewegt die Höhe schon selbst.
      if (gedreht || zug.zieht()) return;
      if (!tastatur && b.querySelector('[data-waechst], [data-abgang]')) return;
      gleite(b, gewachsen);
      if (fuss.current) gleite(fuss.current, gehoben - gewachsen);
    });
    const steht = setTimeout(() => (inhalt.current!.dataset.bereit = ''), 500);
    waechter.observe(b);
    waechter.observe(sockel.current!);
    return () => {
      clearTimeout(steht);
      waechter.disconnect();
      zug.loesen();
      hinaus(h, b, s);
    };
  }, []);

  return (
    <div ref={huelle} style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', overflow: 'clip' }}>
      {/* Eigener Name: das X heißt „Schließen". Hießen beide gleich, kündigte
          VoiceOver zwei identische Knöpfe an. */}
      <div
        ref={schleier}
        data-teil="schleier"
        role="button"
        tabIndex={-1}
        aria-label="Außerhalb tippen, um zu schließen"
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, backgroundColor: colors.schleier, touchAction: 'none', outline: 'none' }}
      />
      <div
        ref={blatt}
        data-teil="blatt"
        style={{
          position: 'relative',
          boxSizing: 'border-box',
          width: '100%',
          maxWidth: MAX_CONTENT_WIDTH,
          maxHeight: `min(100% - ${LUFT_OBEN}px - env(safe-area-inset-top, 0px), 700px + var(--tastatur, 0px))`,
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: colors.bg2,
          borderRadius: `${R.xxl}px ${R.xxl}px 0 0`,
          boxShadow: '0 -6px 28px rgba(12, 28, 32, 0.14)',
          willChange: 'transform',
        }}
      >
        {/* Verlängerung nach unten: füllt, was beim Gleiten kurz frei würde. */}
        <div aria-hidden style={{ position: 'absolute', top: '100%', left: 0, right: 0, height: '100vh', backgroundColor: colors.bg2 }} />
        <div ref={kopf} style={{ flex: 'none', touchAction: 'none', cursor: 'grab', padding: `${Spacing.sm}px ${Spacing.lg}px ${Spacing.sm + 4}px` }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, margin: '0 auto 10px', backgroundColor: colors.border2 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: Spacing.md }}>
            <Type variant="heading" style={{ flex: 1 }}>{title}</Type>
            <PressableScale accessibilityLabel="Schließen" onPress={onClose} style={{ width: 40, height: 40, marginRight: -6, borderRadius: R.md, alignItems: 'center', justifyContent: 'center' }}>
              <X size={20} color={colors.text2} strokeWidth={2} />
            </PressableScale>
          </div>
        </div>
        <div
          ref={inhalt}
          data-teil="inhalt"
          data-fluss=""
          style={{
            flex: '0 1 auto',
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            overflowX: 'hidden',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            scrollbarWidth: 'none',
            padding: `0 ${Spacing.lg}px`,
          }}
        >
          {/* Eigene Hülle: in der Spalte darüber schrumpften die Zeilen, statt zu rollen. */}
          <div style={{ flex: 'none', display: 'flex', flexDirection: 'column' }}>{children}</div>
        </div>
        {/* Ohne eigene Höhe: die Meldung liegt über dem Inhalt, nie über dem Fuß. */}
        <div style={{ flex: 'none', position: 'relative', margin: `0 ${Spacing.lg}px` }}><UndoBar imFenster /></div>
        {footer && (
          <div ref={fuss} style={{ flex: 'none', position: 'relative', display: 'flex', flexDirection: 'column', backgroundColor: colors.bg2, padding: `${Spacing.sm + 4}px ${Spacing.lg}px 0` }}>
            {footer}
          </div>
        )}
        <div
          ref={sockel}
          aria-hidden
          style={{ flex: 'none', height: `max(var(--tastatur, 0px) + ${Spacing.sm + 4}px, env(safe-area-inset-bottom, 0px) + ${Spacing.md}px)` }}
        />
      </div>
    </div>
  );
}

/** Läuft beim Abbau, solange das Fenster noch im Dokument steht. */
function hinaus(huelle: HTMLElement, blatt: HTMLElement, schleier: HTMLElement): void {
  const von = getComputedStyle(blatt).transform;
  const deckt = getComputedStyle(schleier).opacity;
  const abbild = stelleAbbild(huelle);
  if (!abbild) return;
  const teil = (name: string) => abbild.querySelector<HTMLElement>(`[data-teil="${name}"]`)!;
  fahreHinaus(abbild, teil('blatt'), von === 'none' ? undefined : von, { el: teil('schleier'), deckt });
}

/** Herunterziehen am Kopf (Finger und Maus) und am Inhalt, der oben steht (Finger). */
function ziehbar(blatt: HTMLElement, schleier: HTMLElement, kopf: HTMLElement, inhalt: HTMLElement, schliesse: () => void) {
  let start: { x: number; y: number; achse: 'offen' | 'ziehen' | 'nicht' } | null = null;
  let weg = 0;
  let tempo = 0;
  let zuletzt = { y: 0, zeit: 0 };

  const stelle = (y: number) => {
    weg = y;
    blatt.style.transform = y > 0 ? `translateY(${y}px)` : '';
    schleier.style.opacity = y > 0 ? String(Math.max(0, 1 - y / blatt.offsetHeight)) : '';
  };
  const zurueck = () => {
    const y = weg;
    stelle(0);
    if (y > 0 && !istReduziert()) blatt.animate([{ transform: `translateY(${y}px)` }, { transform: 'translateY(0)' }], { duration: 320, easing: KURVE });
  };
  const beginne = (x: number, y: number, zeit: number) => {
    start = { x, y, achse: 'offen' };
    tempo = 0;
    zuletzt = { y, zeit };
  };
  /** Wahr, solange die Bewegung dem Blatt gehört. */
  const bewege = (x: number, y: number, zeit: number): boolean => {
    if (!start || start.achse === 'nicht') return false;
    const dx = x - start.x;
    const dy = y - start.y;
    if (start.achse === 'offen') {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < ABSICHT) return false;
      start.achse = dy > 0 && dy > Math.abs(dx) ? 'ziehen' : 'nicht';
      if (start.achse === 'nicht') return false;
      start.y = y; // ab hier, sonst hüpfte das Blatt um die Absicht weiter
    }
    if (zeit > zuletzt.zeit) tempo = 0.6 * ((y - zuletzt.y) / (zeit - zuletzt.zeit)) + 0.4 * tempo;
    zuletzt = { y, zeit };
    stelle(Math.max(0, y - start.y));
    return true;
  };
  const beende = (zeit: number) => {
    const zog = start?.achse === 'ziehen';
    start = null;
    if (!zog) return;
    const schwung = zeit - zuletzt.zeit < 80 ? tempo : 0;
    if (weg > SCHLIESST_AB || (weg > 12 && schwung > SCHWUNG)) {
      schliesse();
      // Lehnt der Aufrufer ab, kommt das Blatt zurück, statt halb unten zu hängen.
      setTimeout(() => blatt.isConnected && zurueck(), 80);
    } else zurueck();
  };
  const brichAb = () => {
    start = null;
    zurueck();
  };

  // Kopf: Zeiger-Ereignisse. `touch-action: none` hält den Browser heraus.
  const kAb = (e: PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('button, [role="button"]')) return;
    kopf.setPointerCapture(e.pointerId);
    beginne(e.clientX, e.clientY, e.timeStamp);
  };
  const kBewegt = (e: PointerEvent) => void bewege(e.clientX, e.clientY, e.timeStamp);
  const kAuf = (e: PointerEvent) => beende(e.timeStamp);
  kopf.addEventListener('pointerdown', kAb);
  kopf.addEventListener('pointermove', kBewegt);
  kopf.addEventListener('pointerup', kAuf);
  kopf.addEventListener('pointercancel', brichAb);

  // Inhalt: Berührungen, weil nur `touchmove` das Rollen noch abwenden kann.
  const iAb = (e: TouchEvent) => {
    if (e.touches.length !== 1 || inhalt.scrollTop > 0 || (e.target as Element).closest('input, textarea, [data-eigene-geste]')) return;
    beginne(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp);
  };
  const iBewegt = (e: TouchEvent) => {
    if (e.touches.length !== 1) return brichAb();
    if (bewege(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp)) {
      if (e.cancelable) e.preventDefault();
      else brichAb();
    }
  };
  const iAuf = (e: TouchEvent) => beende(e.timeStamp);
  inhalt.addEventListener('touchstart', iAb, { passive: true });
  inhalt.addEventListener('touchmove', iBewegt, { passive: false });
  inhalt.addEventListener('touchend', iAuf);
  inhalt.addEventListener('touchcancel', brichAb);

  return {
    zieht: () => start?.achse === 'ziehen',
    loesen: () => {
      kopf.removeEventListener('pointerdown', kAb);
      kopf.removeEventListener('pointermove', kBewegt);
      kopf.removeEventListener('pointerup', kAuf);
      kopf.removeEventListener('pointercancel', brichAb);
      inhalt.removeEventListener('touchstart', iAb);
      inhalt.removeEventListener('touchmove', iBewegt);
      inhalt.removeEventListener('touchend', iAuf);
      inhalt.removeEventListener('touchcancel', brichAb);
    },
  };
}
