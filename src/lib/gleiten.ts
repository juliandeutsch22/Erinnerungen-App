// gleiten.ts — Bewegungen im Browser, die der Browser selbst zeichnet (Web
// Animations). Sie laufen auch dann rund, wenn React nebenher ein ganzes Fenster
// aufbaut; über reanimated liefe im Web jedes Bild durch JavaScript.

export const KURVE = 'cubic-bezier(0.32, 0.72, 0, 1)';

/** Gilt „Bewegung reduzieren" — am Gerät oder in Stoa? Setzt der ThemeProvider. */
let reduziert = false;
export const setzeReduziert = (an: boolean) => {
  reduziert = an;
};
export const istReduziert = () => reduziert;

/** Das Layout steht schon am Ziel; gezeigt wird der Weg dorthin. Läuft über
 *  `translate`, damit `transform` für Finger und Auftritt frei bleibt. */
export function gleite(el: HTMLElement, versatz: number, dauer = 300): void {
  if (reduziert || Math.abs(versatz) < 1 || !el.animate) return;
  const unterwegs = parseFloat(getComputedStyle(el).translate?.split(' ')[1] ?? '') || 0;
  el.animate([{ translate: `0 ${unterwegs + versatz}px` }, { translate: '0 0' }], { duration: dauer, easing: KURVE });
}

/** Kommen und Zurechtrücken: schnell los, weich an (Ease.out aus motion.tokens). */
export const AUS = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** Ein Element tritt auf. Das Layout steht schon; bei „Bewegung reduzieren" bleibt
 *  nur ein kurzes Einblenden. Danach ist nichts mehr gesetzt. */
export function auftritt(el: HTMLElement, o: { x?: number; y?: number; von?: number; dauer?: number; verzug?: number } = {}): void {
  if (!el.animate) return;
  const { x = 0, y = 0, von = 1, dauer = 240, verzug = 0 } = o;
  if (reduziert) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 });
    return;
  }
  el.animate(
    [{ opacity: 0, transform: `translate(${x}px, ${y}px) scale(${von})` }, { opacity: 1, transform: 'none' }],
    { duration: dauer, delay: verzug, easing: AUS, fill: 'backwards' },
  );
}
