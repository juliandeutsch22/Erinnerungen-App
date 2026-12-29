// icloud.web.ts — der iPhone-Kalender in der Web-App.
import { davKalender } from './davKalender.web';
import { icloudAbgleich, icloudVerbinden, type Rufen } from './icloudAbgleich';
import { useIcloud } from './icloudTyp';
import { rufen } from './server.web';

const rufe: Rufen = (daten) => rufen('icloud', daten);

export const icloud = davKalender({ abgleich: icloudAbgleich, stand: useIcloud, rufe, schloss: 'stoa-icloud', name: 'iPhone-Kalender', herkunft: 'iCloud', klingelt: true });

export async function verbinden(benutzer: string, kennwort: string): Promise<string | null> {
  const fehler = await icloudVerbinden(rufe, benutzer, kennwort);
  if (!fehler) void icloud.takt(true);
  return fehler;
}
