// tastatur.ts — am iPhone regelt `useKeyboardHeight` die Tastatur. Diese Fassung
// ist das Gegenstück zu `tastatur.web.ts` und tut nichts.

/** Auf eine ScrollView legen: Rollen mit dem Finger klappt die Tastatur zu. */
export const rollenKlapptZu = { keyboardDismissMode: 'on-drag' } as const;

/** Verdeckt die Bildschirmtastatur gerade einen Teil des Schirms (nur Browser)? */
export function useTastaturImSchirm(): boolean {
  return false;
}
