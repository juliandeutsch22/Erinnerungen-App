// icloudAbgleich.ts — der iPhone-Kalender als fremder Kalender (davAbgleich.ts).
import { davAbgleich, type Rufen } from './davAbgleich';
import type { DavKalender } from './davTyp';
import { useIcloud } from './icloudTyp';

export type { DavTermin, Rufen } from './davAbgleich';
export { nurInStoa } from './davAbgleich';

export const icloudAbgleich = davAbgleich({ tabelle: 'icloud', stand: useIcloud, name: 'iPhone-Kalender', dort: 'am iPhone' });
const { verbunden } = icloudAbgleich;

/** null = verbunden, sonst der Satz für die Maske. */
export async function icloudVerbinden(rufe: Rufen, benutzer: string, kennwort: string): Promise<string | null> {
  let r: { benutzer: string; kalender: DavKalender[]; fehler?: string };
  try {
    r = await rufe<{ benutzer: string; kalender: DavKalender[] }>({ was: 'verbinden', benutzer, kennwort });
  } catch {
    return 'Der Server ist gerade nicht erreichbar.';
  }
  if (r.fehler === 'kennwort') return 'Apple nimmt das nicht an. Es braucht die E-Mail deines Apple-Accounts und das app-spezifische Passwort, nicht dein gewöhnliches.';
  if (r.fehler) return 'Apple antwortet gerade nicht. Versuch es in ein paar Minuten noch einmal.';
  await verbunden(r.benutzer, r.kalender);
  return null;
}
