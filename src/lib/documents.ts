// documents.ts — Datei-Handling für Termin-Dokumente: Picker → Kopie in den
// App-Container (Ordner „Dokumente"), Öffnen über das iOS-Teilen-Blatt
// (QuickLook-Vorschau) — funktioniert offline, die Datei liegt lokal. Im Web
// liegt sie als Blob in IndexedDB und öffnet sich in einem neuen Tab.
import { Platform } from 'react-native';

import { newId } from '@/data/types';
import { dateiAblegen, dateiAusBase64, dateiBase64, dateienWaehlen, dateiLoeschen, dateiOeffnen } from '@/data/web/dateien';

const web = Platform.OS === 'web';
export const documentsAvailable = web || Platform.OS === 'ios' || Platform.OS === 'android';
const DOC_SUBDIR = 'Dokumente';

function fs(): typeof import('expo-file-system') {
  return require('expo-file-system') as typeof import('expo-file-system');
}

function docsDir() {
  const { Directory, Paths } = fs();
  const dir = new Directory(Paths.document, DOC_SUBDIR);
  if (!dir.exists) dir.create();
  return dir;
}

/** Datei wählen und in den Container kopieren. null = abgebrochen. */
export async function pickAndStoreDocument(): Promise<{ name: string; uri: string } | null> {
  if (!documentsAvailable) return null;
  if (web) {
    const [datei] = await dateienWaehlen('', false);
    if (!datei) return null;
    const endung = datei.name.includes('.') ? (datei.name.split('.').pop() as string).toLowerCase() : 'bin';
    return { name: datei.name, uri: await dateiAblegen(datei, endung) };
  }
  const DocumentPicker = require('expo-document-picker') as typeof import('expo-document-picker');
  const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (res.canceled || res.assets.length === 0) return null;
  const asset = res.assets[0];
  const { File } = fs();
  const ext = (asset.name.split('.').pop() || 'pdf').toLowerCase();
  const dest = new File(docsDir(), `${newId()}.${ext}`);
  new File(asset.uri).copy(dest);
  return { name: asset.name, uri: dest.uri };
}

/** Öffnet die iOS-Vorschau (QuickLook via Teilen-Blatt), im Web einen Tab. */
export async function openDocument(uri: string, name: string): Promise<void> {
  if (!documentsAvailable) return;
  if (web) return dateiOeffnen(uri, name);
  const Sharing = require('expo-sharing') as typeof import('expo-sharing');
  await Sharing.shareAsync(uri);
}

export function deleteStoredDocument(uri: string): void {
  if (web) {
    void dateiLoeschen(uri).catch(() => {});
    return;
  }
  try {
    const { File } = fs();
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    /* Datei weg = Ziel erreicht */
  }
}

/** Backup: Datei als Base64 lesen — große Dateien (> 10 MB) werden als
 *  reine Verknüpfung gesichert, damit Backups handlich bleiben. Im Browser gibt
 *  es keine Grenze: dort ist die Backup-Datei die einzige zweite Kopie. */
export const DOC_BACKUP_LIMIT = web ? Infinity : 10 * 1024 * 1024;
export async function readDocumentBase64(uri: string): Promise<string | null> {
  try {
    if (web) return await dateiBase64(uri, DOC_BACKUP_LIMIT);
    const { File } = fs();
    const f = new File(uri);
    if (!f.exists || (f.size ?? 0) > DOC_BACKUP_LIMIT) return null;
    return await f.base64();
  } catch {
    return null;
  }
}

export async function writeDocumentFromBase64(ext: string, base64: string): Promise<string | null> {
  if (web) return dateiAusBase64(ext, base64);
  try {
    const { File } = fs();
    const dest = new File(docsDir(), `${newId()}.${ext}`);
    dest.create({ overwrite: true });
    dest.write(base64, { encoding: 'base64' });
    return dest.uri;
  } catch {
    return null;
  }
}
