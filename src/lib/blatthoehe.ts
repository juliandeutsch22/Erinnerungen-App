// blatthoehe.ts — geht in einem Fenster (BottomSheet.web.tsx) ein Bereich auf oder
// zu, wächst oder schrumpft das Blatt über dieselbe Zeit mit. Ohne das folgte es
// nur, bis es an seiner größten Höhe ansteht, und stoppte dort hart.

const laeufe = new WeakMap<HTMLElement, Animation>();

/** Nach dem Start der Bewegung darin aufrufen, mit derselben Zeit und Kurve. */
export function blattGehtMit(el: HTMLElement, zeit: KeyframeAnimationOptions): void {
  const blatt = el.closest<HTMLElement>('[data-teil="blatt"]');
  if (!blatt) return;
  const von = blatt.offsetHeight;
  laeufe.get(blatt)?.cancel();
  // Wie hoch wird es, wenn alles angekommen ist? `!important` sticht Animationen.
  const kommt = [...blatt.querySelectorAll<HTMLElement>('[data-waechst]')];
  const geht = [...blatt.querySelectorAll<HTMLElement>('[data-abgang]')];
  for (const k of kommt) k.style.setProperty('height', 'auto', 'important');
  for (const g of geht) g.style.setProperty('display', 'none', 'important');
  const bis = blatt.offsetHeight;
  for (const k of kommt) k.style.removeProperty('height');
  for (const g of geht) g.style.setProperty('display', 'flex');
  if (von === bis) return;
  const lauf = blatt.animate([{ height: `${von}px` }, { height: `${bis}px` }], { ...zeit, fill: 'backwards' });
  laeufe.set(blatt, lauf);
  lauf.onfinish = () => laeufe.delete(blatt);
}

/** Etwas anderes bestimmt die Höhe (die Tastatur kommt oder geht). */
export function blattLoesen(blatt: HTMLElement): void {
  laeufe.get(blatt)?.cancel();
  laeufe.delete(blatt);
}
