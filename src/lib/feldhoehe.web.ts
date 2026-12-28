// feldhoehe.web.ts — ein mehrzeiliges Feld wächst mit seinem Text, wie am iPhone.
// Sonst rollte der Anfang im Feld aus dem Bild. Neuere Browser können das selbst
// (`field-sizing`, public/index.html); für die anderen wird hier gemessen.

const kannEsSelbst = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');

/** Gibt einem mehrzeiligen Feld die Höhe seines Textes (nur Browser). */
export function passeAn(feld: unknown): void {
  if (kannEsSelbst || !(feld instanceof HTMLTextAreaElement) || feld.offsetHeight === 0) return;
  // Beim Messen ist das Feld kurz niedrig. Was darüber rollt, bliebe sonst verrutscht.
  const stand: [Element, number][] = [];
  for (let e = feld.parentElement; e; e = e.parentElement) if (e.scrollTop > 0) stand.push([e, e.scrollTop]);
  feld.style.height = 'auto';
  feld.style.height = `${feld.scrollHeight + feld.offsetHeight - feld.clientHeight}px`;
  for (const [e, y] of stand) e.scrollTop = y;
}

/** Hält die Höhe, auch wenn Text oder Breite sich ohne Tippen ändern. Gibt das Ende zurück. */
export function haltePassend(feld: unknown): (() => void) | undefined {
  if (kannEsSelbst || !(feld instanceof HTMLTextAreaElement)) return undefined;
  let breite = -1;
  // Meldet sich auch, wenn ein verborgener Bereich sichtbar wird.
  const waechter = new ResizeObserver(() => {
    if (feld.offsetWidth === breite) return;
    breite = feld.offsetWidth;
    passeAn(feld);
  });
  waechter.observe(feld);
  return () => waechter.disconnect();
}
