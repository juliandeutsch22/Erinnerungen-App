// photos.ts — Foto-Ablage für Termin-Rückblicke. Ausgewählte Bilder werden in
// den App-Container kopiert (document/event-photos), damit sie unabhängig von
// der Fotomediathek erhalten bleiben und im Backup-Container liegen. Im Web
// liegt die Kopie als Blob in IndexedDB (data/web/dateien.ts).
import { Platform } from 'react-native';

import { newId } from '@/data/types';
import { bildVerkleinern, dateiAblegen, dateienWaehlen, dateiLoeschen } from '@/data/web/dateien';

const web = Platform.OS === 'web';
export const photosAvailable = web || Platform.OS === 'ios' || Platform.OS === 'android';

const MAX_AUSWAHL = 12;
const SUBDIR = 'event-photos';

function fs(): typeof import('expo-file-system') {
  return require('expo-file-system') as typeof import('expo-file-system');
}
function picker(): typeof import('expo-image-picker') {
  return require('expo-image-picker') as typeof import('expo-image-picker');
}

function photosDir(): import('expo-file-system').Directory {
  const { Directory, Paths } = fs();
  const dir = new Directory(Paths.document, SUBDIR);
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

/** Öffnet die Fotomediathek, kopiert die Auswahl in den Container. Gibt die neuen URIs zurück. */
export async function pickAndStorePhotos(): Promise<string[]> {
  if (!photosAvailable) return [];
  if (web) {
    const uris: string[] = [];
    for (const datei of (await dateienWaehlen('image/*', true)).slice(0, MAX_AUSWAHL)) {
      const bild = await bildVerkleinern(datei);
      if (bild) uris.push(await dateiAblegen(bild, 'jpg'));
    }
    return uris;
  }
  const ImagePicker = picker();
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return [];

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    quality: 0.8,
    selectionLimit: MAX_AUSWAHL,
  });
  if (result.canceled) return [];

  const { File } = fs();
  const dir = photosDir();
  const stored: string[] = [];
  for (const asset of result.assets) {
    try {
      const ext = (asset.fileName?.split('.').pop() || asset.uri.split('.').pop() || 'jpg').toLowerCase();
      const dest = new File(dir, `${newId()}.${ext}`);
      await new File(asset.uri).copy(dest);
      stored.push(dest.uri);
    } catch {
      /* einzelnes Bild überspringen, Rest weiter kopieren */
    }
  }
  return stored;
}

/** Löscht die Container-Kopie (nicht das Original in der Mediathek). */
export function deleteStoredPhoto(uri: string): void {
  if (!photosAvailable) return;
  if (web) {
    void dateiLoeschen(uri).catch(() => {});
    return;
  }
  try {
    const { File } = fs();
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    /* schon weg */
  }
}
