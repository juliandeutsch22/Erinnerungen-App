// backupFile.ts — Datei-IO für Backups. Trennt das Dateisystem-/
// Share-/Picker-Handling von der reinen Backup-Logik (backup.ts, testbar).
//
// Fotos liegen als Dateien im Container (document/event-photos). Fürs Backup
// werden sie als Base64 in die JSON-Datei eingebettet und beim Import wieder als
// echte Dateien herausgeschrieben — so überlebt der Rückblick auch eine
// komplette Neuinstallation (nicht nur den 7-Tage-Signatur-Zyklus).
//
// Web: Fotos liegen als Blobs in IndexedDB, die Datei kommt über den Datei-Dialog
// des Browsers und geht als Download hinaus (`shareBackup`).
import { Platform } from 'react-native';

import { shareBackup } from '@/data/backup';
import { newId } from '@/data/types';
import { dateiAusBase64, dateiBase64, dateienWaehlen } from '@/data/web/dateien';

const web = Platform.OS === 'web';

export const fileBackupAvailable = Platform.OS === 'ios' || Platform.OS === 'android';

const PHOTO_SUBDIR = 'event-photos';

function fs(): typeof import('expo-file-system') {
  return require('expo-file-system') as typeof import('expo-file-system');
}

function photosDir(): import('expo-file-system').Directory {
  const { Directory, Paths } = fs();
  const dir = new Directory(Paths.document, PHOTO_SUBDIR);
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

/** Endung aus einer Foto-URI (Fallback jpg) — bestimmt den Dateinamen beim Import. */
export function extFromUri(uri: string): string {
  const ext = uri.split('?')[0].split('.').pop();
  return ext && ext.length <= 5 ? ext.toLowerCase() : 'jpg';
}

/** Liest die Bilddatei als Base64 (für den Export). null, wenn nicht lesbar. */
export async function readPhotoBase64(uri: string): Promise<string | null> {
  if (web) return dateiBase64(uri).catch(() => null);
  if (!fileBackupAvailable) return null;
  try {
    const { File } = fs();
    const file = new File(uri);
    if (!file.exists) return null;
    return await file.base64();
  } catch {
    return null;
  }
}

/** Schreibt Base64-Bilddaten als neue Container-Datei; gibt deren URI zurück. */
export async function writePhotoFromBase64(ext: string, base64: string): Promise<string | null> {
  if (web) return dateiAusBase64(ext, base64);
  if (!fileBackupAvailable) return null;
  try {
    const { File } = fs();
    const dest = new File(photosDir(), `${newId()}.${ext}`);
    dest.create({ overwrite: true });
    dest.write(base64, { encoding: 'base64' });
    return dest.uri;
  } catch {
    return null;
  }
}

/** Schreibt das Backup-JSON in eine Cache-Datei und öffnet das Teilen-Sheet. */
export const saveAndShareBackup = (json: string, filename = 'erinnerungen-backup.json'): Promise<void> =>
  dateiTeilen(json, filename, { mimeType: 'application/json', dialogTitle: 'Erinnerungen-Backup sichern', UTI: 'public.json' });

/** Eine Tabelle für Excel oder Numbers: am iPhone über das Teilen-Blatt, im Browser als Download. */
export async function tabelleSichern(csv: string, filename: string): Promise<void> {
  if (web) return shareBackup(csv, filename, 'text/csv;charset=utf-8');
  return dateiTeilen(csv, filename, { mimeType: 'text/csv', dialogTitle: 'Tabelle sichern', UTI: 'public.comma-separated-values-text' });
}

async function dateiTeilen(inhalt: string, filename: string, wie: { mimeType: string; dialogTitle: string; UTI: string }): Promise<void> {
  const { File, Paths } = fs();
  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  file.write(inhalt);

  const Sharing = require('expo-sharing') as typeof import('expo-sharing');
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, wie);
  }
}

/** Lässt eine Backup-Datei auswählen und liefert ihren Textinhalt (JSON). */
export async function pickBackupFile(): Promise<string | null> {
  if (web) {
    const [datei] = await dateienWaehlen('application/json,.json', false);
    return datei ? datei.text() : null;
  }
  const DocumentPicker = require('expo-document-picker') as typeof import('expo-document-picker');
  const res = await DocumentPicker.getDocumentAsync({ type: 'application/json', copyToCacheDirectory: true });
  if (res.canceled || !res.assets?.[0]) return null;
  const { File } = fs();
  return await new File(res.assets[0].uri).text();
}
