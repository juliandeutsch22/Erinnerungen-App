// dateiabfall.ts — Dateien gelöschter Fotos und Dokumente. Der Eintrag geht gleich,
// die Datei erst später: bis dahin lässt sich das Löschen zurücknehmen. Entsorgt
// wird beim nächsten Start, und nur, was wirklich nirgends mehr hängt.
import { Platform } from 'react-native';

import { getDocumentRepository, getPhotoRepository } from '@/data/index';
import { kvStorage } from '@/data/kvStorage';
import { abfallEntsorgen as imBrowserEntsorgen, merkeAbfall as imBrowserMerken } from '@/data/web/termine';
import { deleteStoredPhoto } from '@/lib/photos';

const KEY = 'stoa.dateiabfall';
type Eintrag = { uri: string; seit: number };
const RUHE_MS = 5 * 60_000;

const liste = async (): Promise<Eintrag[]> => {
  const roh = await kvStorage.getItem(KEY);
  return roh ? (JSON.parse(roh) as Eintrag[]) : [];
};

export async function merkeAbfall(uri: string): Promise<void> {
  if (Platform.OS === 'web') return imBrowserMerken([uri]);
  await kvStorage.setItem(KEY, JSON.stringify([...(await liste()), { uri, seit: Date.now() }]));
}

export async function abfallEntsorgen(now = Date.now()): Promise<void> {
  if (Platform.OS === 'web') return imBrowserEntsorgen(now);
  const da = await liste();
  const reif = da.filter((x) => now - x.seit >= RUHE_MS);
  if (reif.length === 0) return;
  const gebraucht = new Set([...(await getPhotoRepository().getAll()), ...(await getDocumentRepository().getAll())].map((x) => x.uri));
  // Fotos und Dokumente sind am iPhone beide einfach Dateien der App.
  for (const { uri } of reif) if (!gebraucht.has(uri)) deleteStoredPhoto(uri);
  await kvStorage.setItem(KEY, JSON.stringify(da.filter((x) => !reif.includes(x))));
}
