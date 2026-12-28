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
