// fensterfahrt.ts — wie Fenster im Browser kommen und gehen (BottomSheet, Vollbild).
//
// Wer ein Fenster schließt, nimmt es bei React sofort heraus. Hinaus fährt deshalb
// ein Abbild davon: eine Kopie des Dokumentteils, die nichts mehr annimmt.
import { istReduziert, KURVE } from '@/lib/gleiten';

const HEREIN_MS = 420;
const HINAUS_MS = 280;

export function fahreHerein(el: HTMLElement): void {
  if (istReduziert()) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
  else el.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], { duration: HEREIN_MS, easing: KURVE });
}

/** Im Abbau eines Layout-Effekts aufrufen: dort steht das Fenster noch im Dokument. */
export function stelleAbbild(huelle: HTMLElement): HTMLElement | null {
  if (!huelle.isConnected) return null;
  const abbild = huelle.cloneNode(true) as HTMLElement;
  // Was jemand getippt und wohin er gerollt hat, steht nicht im Markup.
  const felder = huelle.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  abbild.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach((f, i) => {
    f.value = f.type === 'file' ? '' : felder[i].value;
    f.autofocus = false;
  });
  // Die Meldung steht an der Wurzel weiter; im Abbild stünde sie doppelt da.
  abbild.querySelectorAll('[data-meldung]').forEach((m) => Object.assign((m as HTMLElement).style, { visibility: 'hidden' }));
  abbild.inert = true;
  abbild.setAttribute('aria-hidden', 'true');
  abbild.dataset.abbild = '';
  Object.assign(abbild.style, { pointerEvents: 'none', zIndex: '10000' });
  // Die Tastatur geht jetzt zu; das Abbild behält seine Höhe.
  abbild.style.setProperty('--tastatur', getComputedStyle(document.documentElement).getPropertyValue('--tastatur') || '0px');
  document.body.append(abbild);
  const vorher = huelle.querySelectorAll('*');
  abbild.querySelectorAll('*').forEach((el, i) => {
    if (vorher[i].scrollTop > 0) el.scrollTop = vorher[i].scrollTop;
    if (vorher[i].scrollLeft > 0) el.scrollLeft = vorher[i].scrollLeft;
  });
  return abbild;
}

/** Fährt `teil` hinaus, blendet den Schleier aus und räumt das Abbild weg. */
export function fahreHinaus(abbild: HTMLElement, teil: HTMLElement, von = 'translateY(0)', schleier?: { el: HTMLElement; deckt: string }): void {
  const ruhig = istReduziert();
  const lauf = { duration: ruhig ? 140 : HINAUS_MS, easing: ruhig ? 'linear' : KURVE, fill: 'forwards' as const };
  schleier?.el.animate([{ opacity: schleier.deckt }, { opacity: 0 }], lauf);
  teil.animate(ruhig ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: von }, { transform: 'translateY(100%)' }], lauf);
  setTimeout(() => abbild.remove(), lauf.duration + 20);
}
