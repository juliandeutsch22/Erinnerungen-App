// zurueck.ts — der Zurück-Knopf, der immer irgendwohin führt. Nach einem
// Neuladen, einem Lesezeichen oder einem Deep-Link gibt es keinen Verlauf;
// `router.back()` täte dann schlicht nichts.
import { merkeZurueck } from '@/lib/fahrt';

type Router = { canGoBack: () => boolean; back: () => void; replace: (href: '/heute') => void };

export function zurueck(router: Router): void {
  merkeZurueck();
  if (router.canGoBack()) router.back();
  else router.replace('/heute');
}
