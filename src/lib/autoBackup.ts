// autoBackup.ts — stilles wöchentliches Sicherheitsnetz gegen den
// 7-Tage-Signatur-Zyklus: schreibt das volle JSON-Backup (inkl. Fotos als
// Base64) in den Ordner „Backups" im App-Dokumentverzeichnis. Der ist über
// die Dateien-App sichtbar (UIFileSharingEnabled) und wird von iCloud-Backup
// erfasst. Behalten werden die letzten 4 Stände.
import { Platform } from 'react-native';

import { type BackupStoreSlice, exportToJsonString } from '@/data/backup';
import { alle, hole, loesche, schreibe } from '@/data/web/idb';
import { server } from '@/data/web/server';
import { extFromUri, readPhotoBase64 } from '@/lib/backupFile';
import { readDocumentBase64 } from '@/lib/documents';

const BACKUP_DIR = 'Backups';
const KEEP = 4;
export const AUTO_BACKUP_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

function fs(): typeof import('expo-file-system') {
  return require('expo-file-system') as typeof import('expo-file-system');
}

/** Fällig, wenn noch nie gesichert oder das letzte Backup > 7 Tage her ist. */
export function isAutoBackupDue(lastAt: string, now: Date = new Date()): boolean {
  if (!lastAt) return true;
  const last = Date.parse(lastAt);
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= AUTO_BACKUP_INTERVAL_MS;
}

export type BackupEntry = { name: string; date: string };

const web = Platform.OS === 'web';
// Im Web liegen die Stände im Konto, mit einer Kopie im Browser. Sie helfen
// gegen den eigenen Fehlgriff: der gleicht sich sonst auf alle Geräte ab.
// Zwei statt vier: Fotos stecken in jedem Stand noch einmal.
const KEEP_WEB = 2;
type WebBackup = { id: string; blob: Blob };

function eintrag(name: string): BackupEntry {
  return { name, date: name.replace('stoa-backup-', '').replace('.json', '') };
}

const ORDNER = 'sicherungen';
const imKonto = async (): Promise<string[]> =>
  ((await server?.dateienAuflisten(ORDNER).catch(() => [])) ?? []).filter((n) => n.startsWith('stoa-backup-'));

async function runWebBackup(store: BackupStoreSlice, now: Date): Promise<string | null> {
  // Offline fehlten die Fotos, die nur im Konto liegen — ein halber Stand
  // verdrängte dann einen ganzen.
  if (server && !navigator.onLine) return null;
  try {
    const json = await exportToJsonString({ ...store, readPhotoBase64, extFromUri, readDocumentBase64 }, now);
    const id = `stoa-backup-${now.toISOString().slice(0, 10)}.json`;
    const blob = new Blob([json], { type: 'application/json' });
    await schreibe<WebBackup>('backups', [{ id, blob }]);
    // Zu groß für den Speicher des Kontos (50 MB)? Dann bleibt der Stand hier.
    const oben = await server?.dateiHochladen(`${ORDNER}/${id}`, blob).then(() => true, () => false);
    if (oben) {
      const alt = (await imKonto()).sort().slice(0, -KEEP_WEB);
      if (alt.length > 0) await server?.dateienLoeschen(alt.map((n) => `${ORDNER}/${n}`)).catch(() => {});
    }
    const namen = (await alle<WebBackup>('backups')).map((b) => b.id).sort();
    for (const alt of namen.slice(0, -KEEP_WEB)) await loesche('backups', alt);
    return id;
  } catch {
    return null;
  }
}

/** Vorhandene Auto-Backup-Stände, neueste zuerst. */
export async function listBackups(): Promise<BackupEntry[]> {
  if (web) {
    const hier = (await alle<WebBackup>('backups').catch(() => [])).map((b) => b.id);
    return [...new Set([...hier, ...(await imKonto())])]
      .map(eintrag)
      .sort((a, b) => (a.name < b.name ? 1 : -1));
  }
  try {
    const { Directory, File, Paths } = fs();
    const dir = new Directory(Paths.document, BACKUP_DIR);
    if (!dir.exists) return [];
    return dir
      .list()
      .filter((e) => e instanceof File && e.name.startsWith('stoa-backup-') && e.name.endsWith('.json'))
      .map((e) => eintrag(e.name))
      .sort((a, b) => (a.name < b.name ? 1 : -1));
  } catch {
    return [];
  }
}

/** Inhalt eines Backup-Stands lesen. */
export async function readBackup(name: string): Promise<string | null> {
  if (web) {
    const blob = (await hole<WebBackup>('backups', name).catch(() => null))?.blob ?? (await server?.dateiHolen(`${ORDNER}/${name}`).catch(() => null));
    return (await blob?.text()) ?? null;
  }
  try {
    const { Directory, File, Paths } = fs();
    return await new File(new Directory(Paths.document, BACKUP_DIR), name).text();
  } catch {
    return null;
  }
}

/** Führt das Backup aus. Liefert den Dateinamen oder null. */
export async function runAutoBackup(store: BackupStoreSlice, now: Date = new Date()): Promise<string | null> {
  if (web) return runWebBackup(store, now);
  try {
    const { Directory, File, Paths } = fs();
    const dir = new Directory(Paths.document, BACKUP_DIR);
    if (!dir.exists) dir.create();

    const json = await exportToJsonString({ ...store, readPhotoBase64, extFromUri, readDocumentBase64 }, now);
    const name = `stoa-backup-${now.toISOString().slice(0, 10)}.json`;
    const file = new File(dir, name);
    file.write(json);

    // Rotation: nur die letzten KEEP Stände behalten (Namen sortieren = Datum).
    const backups = dir
      .list()
      .filter((e) => e instanceof File && e.name.startsWith('stoa-backup-'))
      .map((e) => e as InstanceType<typeof File>)
      .sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const old of backups.slice(0, Math.max(0, backups.length - KEEP))) {
      try {
        old.delete();
      } catch {
        /* Rotation ist Kür — Fehler still schlucken */
      }
    }
    return name;
  } catch {
    return null;
  }
}
