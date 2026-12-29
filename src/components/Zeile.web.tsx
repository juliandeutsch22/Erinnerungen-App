// Zeile.web.tsx — was in einer Liste kommt und geht, macht sich Platz bzw. gibt
// ihn frei, statt dass alles darunter springt. Schnittstelle in Zeile.tsx.
//
//  · Kommt eine Zeile dazu, öffnet sich ihre Höhe. Nur in einem Abschnitt, der
//    schon steht (`data-bereit`: Reveal.web.tsx, BottomSheet.web.tsx) — beim
//    Laden wächst nichts.
//    Ebenso wenig, was beim Rollen nachkommt (lib/nachschub).
//  · Geht eine, nimmt React sie sofort heraus. An ihrer Stelle bleibt ein Abbild,
//    das zugeht. Laufende Bewegungen (der Haken) laufen darin weiter.
//  · Geht oder kommt ein ganzer Abschnitt, bewegt sich nur er, nicht jede Zeile
//    darin.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { ZeileProps } from '@/components/Zeile';
import { blattGehtMit } from '@/lib/blatthoehe';
import { istReduziert, KURVE } from '@/lib/gleiten';
import { kommtNach } from '@/lib/nachschub';

const AUF_MS = 260;
const ZU_MS = 220;
/** Ein Klappbereich ist oft höher als alles darunter: er geht gleichmäßiger auf,
 *  sonst schösse alles in zwei Bildern davon. Auf und zu gleich lang, damit ein
 *  Fenster beim Wechsel von einem zum anderen ruhig bleibt. */
const KLAPP = { duration: 280, easing: 'cubic-bezier(0.35, 0.1, 0.15, 1)' };
/** Kommt oder geht mehr auf einmal, ist es ein neuer Stand und keine Handlung. */
const HOECHSTENS = 12;

let imSchwung = 0;
function zuViele(): boolean {
  if (imSchwung === 0) setTimeout(() => (imSchwung = 0), 0);
  imSchwung += 1;
  return imSchwung > HOECHSTENS;
}

/** In einem Bereich, der gerade nicht vorn ist, sieht niemand zu. */
const zuSehen = (el: HTMLElement) => el.checkVisibility?.({ visibilityProperty: true }) ?? true;

/** Der Abstand, den ein `gap` des Elternteils beim Verschwinden mitnähme. */
const fuge = (el: HTMLElement) => parseFloat(getComputedStyle(el.parentElement!).rowGap) || 0;

function gehtAuf(el: HTMLElement, klapp: boolean): void {
  const hoehe = el.offsetHeight;
  if (hoehe === 0) return;
  el.style.overflowY = 'clip'; // seitlich frei: dort kann gerade gewischt werden
  el.dataset.waechst = '';
  const zeit = klapp ? KLAPP : { duration: AUF_MS, easing: KURVE };
  const lauf = el.animate(
    [{ height: '0px', marginBottom: `${-fuge(el)}px`, opacity: 0 }, { height: `${hoehe}px`, marginBottom: '0px', opacity: 1 }],
    zeit,
  );
  blattGehtMit(el, zeit);
  const fertig = () => {
    el.style.overflowY = '';
    delete el.dataset.waechst;
  };
  lauf.onfinish = fertig;
  lauf.oncancel = fertig;
}

/** Überträgt, was im Original gerade läuft, an dieselbe Stelle im Abbild. */
function laeuftWeiter(von: HTMLElement, nach: HTMLElement): void {
  const alt = [von, ...von.querySelectorAll('*')];
  const neu = [nach, ...nach.querySelectorAll('*')];
  for (const a of von.getAnimations({ subtree: true })) {
    const wirkung = a.effect;
    if (!(wirkung instanceof KeyframeEffect) || wirkung.pseudoElement) continue;
    const ziel = neu[alt.indexOf(wirkung.target as Element)];
    if (!ziel || ziel === nach) continue;
    ziel.animate(wirkung.getKeyframes() as Keyframe[], wirkung.getTiming()).currentTime = a.currentTime;
  }
}

function gehtZu(el: HTMLElement, haelt: number, klapp: boolean): void {
  const hoehe = el.offsetHeight;
  // Weggewischt: ihr Platz ist schon zu.
  if (hoehe < 2) return;
  const deckt = getComputedStyle(el).opacity;
  const abbild = el.cloneNode(true) as HTMLElement;
  abbild.inert = true;
  abbild.setAttribute('aria-hidden', 'true');
  abbild.dataset.abgang = '';
  delete abbild.dataset.zeile;
  Object.assign(abbild.style, { overflowY: 'clip', pointerEvents: 'none' });
  const spalt = fuge(el);
  el.before(abbild);
  laeuftWeiter(el, abbild);
  // Das Original steht bis zum Ende dieses Schritts noch daneben.
  el.style.display = 'none';
  const zeit = { ...(klapp ? KLAPP : { duration: ZU_MS, easing: KURVE }), delay: haelt };
  abbild.animate(
    [{ height: `${hoehe}px`, marginBottom: '0px', opacity: deckt }, { height: '0px', marginBottom: `${-spalt}px`, opacity: 0 }],
    { ...zeit, fill: 'both' },
  ).onfinish = () => abbild.remove();
  blattGehtMit(abbild, zeit);
}

function Bewegt({ children, haelt = 0, immer = false, klapp = false }: ZeileProps & { immer?: boolean; klapp?: boolean }) {
  const ref = useRef<View>(null);
  const halt = useRef(haelt);
  useLayoutEffect(() => {
    halt.current = haelt;
    const el = ref.current as unknown as HTMLElement;
    if (haelt > 0) el.dataset.haelt = String(haelt);
    else delete el.dataset.haelt;
  });
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement;
    const oben = el.parentElement?.closest<HTMLElement>('[data-zeile]');
    const abschnitt = el.closest<HTMLElement>('[data-fluss]');
    // Kinder kommen vor ihren Eltern an die Reihe: fehlt oben `data-da`, ist der
    // Abschnitt selbst gerade erst da und bewegt sich als Ganzes.
    const neuMitOben = !!oben && oben.dataset.da === undefined;
    const darf = () => immer || abschnitt?.dataset.bereit !== undefined;
    if (darf() && !kommtNach() && !neuMitOben && !istReduziert() && zuSehen(el) && !zuViele()) gehtAuf(el, klapp);
    el.dataset.da = '';
    return () => {
      // Eltern räumen vor ihren Kindern auf: geht oben etwas, geht das hier mit.
      const mitOben = el.parentElement?.closest('[data-geht]');
      el.dataset.geht = '';
      if (mitOben || !el.isConnected || istReduziert() || !zuSehen(el)) return;
      // Auch wenn der ganze Abschnitt geht, soll ein frischer Haken zu sehen sein.
      const laenger = Math.max(halt.current, ...[...el.querySelectorAll<HTMLElement>('[data-haelt]')].map((z) => Number(z.dataset.haelt)));
      if ((laenger > 0 || darf()) && !zuViele()) gehtZu(el, laenger, klapp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View ref={ref} {...({ dataSet: { zeile: '' } } as object)}>
      {children}
    </View>
  );
}

export function Zeile(props: ZeileProps) {
  return <Bewegt {...props} />;
}

export function Klapp({ offen, children }: { offen: boolean; children: React.ReactNode }) {
  const [warZu, setWarZu] = useState(!offen);
  if (!offen && !warZu) setWarZu(true);
  return offen ? <Bewegt immer={warZu} klapp>{children}</Bewegt> : null;
}
