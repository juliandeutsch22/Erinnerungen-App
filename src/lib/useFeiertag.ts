// useFeiertag.ts — Feiertage, wie der Nutzer sie sehen will (Einstellungen).
import { useSettings } from '@/theme/settings.store';

import { feiertagAm } from './feiertage';

const keiner = () => null;
/** Liefert zu einem Tag den Namen des Feiertags, oder null. */
export const useFeiertag = (): ((tag: string) => string | null) => (useSettings((s) => s.feiertage) ? feiertagAm : keiner);
