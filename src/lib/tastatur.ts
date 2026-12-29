// tastatur.ts — am iPhone regelt `useKeyboardHeight` die Tastatur. Diese Fassung
// ist das Gegenstück zu `tastatur.web.ts` und tut nichts.

/** Nur im Browser gibt es etwas, das rollt und ein Element ist. */
export const rollerVon = (_el: unknown): HTMLElement | null => null;

/** Auf den Roller einer Schreibfläche legen. Am iPhone klappt Ziehen die Tastatur zu;
 *  halb offen gezogen holte iOS sie zurück und sprang ans Ende der Notiz. */
export const schreibRoller = { keyboardDismissMode: 'on-drag' } as const;

/** Auf eine ScrollView legen: Rollen mit dem Finger klappt die Tastatur zu. */
export const rollenKlapptZu = { keyboardDismissMode: 'on-drag' } as const;
