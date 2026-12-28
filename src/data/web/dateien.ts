// dateien.ts — Fotos und Dokumente der Web-App: Blobs in IndexedDB statt
// Dateien im App-Container. Das Original liegt im Konto (Cloud Storage);
// abgleich.ts lädt Neues hoch, Fremdes kommt beim ersten Ansehen herunter. Nach außen zählt nur die URI `stoa-datei:<id>.<ext>`;
// sie steht in denselben Feldern wie auf dem iPhone der Dateipfad.
import { newId } from '../types';
import { dateiVomServer } from './abgleich';
import { dateiSchreiben, hole } from './idb';
import { server } from './server';

const SCHEMA = 'stoa-datei:';

type Datei = { id: string; blob: Blob };

export const istWebDatei = (uri: string): boolean => uri.startsWith(SCHEMA);

function idVon(uri: string): string {
  return uri.slice(SCHEMA.length).split('.')[0];
}

/** Mehr nimmt der Speicher des Kontos je Datei nicht an (siehe storage.rules). */
const MAX_BYTES = 50 * 1024 * 1024;
export class DateiZuGross extends Error {
  constructor() {
    super('Diese Datei ist größer als 50 MB — so große Dateien kann Stoa nicht aufbewahren.');
  }
}

export async function dateiAblegen(blob: Blob, ext: string): Promise<string> {
  if (blob.size > MAX_BYTES) throw new DateiZuGross();
  const id = newId();
  await dateiSchreiben(id, blob);
  return `${SCHEMA}${id}.${ext}`;
}

export async function dateiLesen(uri: string): Promise<Blob | null> {
  if (!istWebDatei(uri)) return null;
  return (await hole<Datei>('dateien', idVon(uri)))?.blob ?? (await dateiVomServer(server, idVon(uri)));
}

// Anzeige-Adressen leben bis zum Neuladen: ein Blob-Verweis kostet fast nichts
// (die Bytes liegen auf der Platte), und so flackert beim Blättern nichts.
const urls = new Map<string, Promise<string | null>>();

export function anzeigeUrl(uri: string): Promise<string | null> {
  let url = urls.get(uri);
  if (!url) {
    url = dateiLesen(uri).then((b) => {
      // Gerade nicht zu bekommen (offline)? Beim nächsten Ansehen neu versuchen.
      if (!b) urls.delete(uri);
      return b ? URL.createObjectURL(b) : null;
    });
    urls.set(uri, url);
  }
  return url;
}

export async function dateiLoeschen(uri: string): Promise<void> {
  if (!istWebDatei(uri)) return;
  await dateiSchreiben(idVon(uri), null);
  const url = await urls.get(uri);
  urls.delete(uri);
  if (url) URL.revokeObjectURL(url);
}

export async function dateiBase64(uri: string, limit = Infinity): Promise<string | null> {
  const blob = await dateiLesen(uri);
  if (!blob || blob.size > limit) return null;
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? null);
    r.onerror = () => resolve(null);
    r.readAsDataURL(blob);
  });
}

const TYPEN: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  heic: 'image/heic', pdf: 'application/pdf', txt: 'text/plain',
};

/** null = unlesbare Daten. Ist dagegen der Speicher voll, WIRFT es — damit die
 *  Wiederherstellung abbricht, bevor sie den alten Bestand geleert hat. */
export async function dateiAusBase64(ext: string, base64: string): Promise<string | null> {
  let roh: string;
  try {
    roh = atob(base64);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(roh.length);
  for (let i = 0; i < roh.length; i++) bytes[i] = roh.charCodeAt(i);
  return dateiAblegen(new Blob([bytes], { type: TYPEN[ext] ?? 'application/octet-stream' }), ext);
}

/** Datei-Dialog des Browsers. Leeres Array = abgebrochen. */
export function dateienWaehlen(accept: string, mehrere: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = mehrere;
    input.style.display = 'none';
    const fertig = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.onchange = () => fertig([...(input.files ?? [])]);
    input.addEventListener('cancel', () => fertig([]));
    // Safari löst einen Dialog nur für ein Feld aus, das im Dokument hängt.
    document.body.appendChild(input);
    input.click();
  });
}

const MAX_KANTE = 2048;

/** Verkleinert ein Foto — der Browser-Speicher ist begrenzt, ein Rückblick
 *  braucht keine 12 Megapixel. null = der Browser kann das Format nicht lesen. */
export async function bildVerkleinern(datei: Blob): Promise<Blob | null> {
  const url = URL.createObjectURL(datei);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const f = Math.min(1, MAX_KANTE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * f));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * f));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Nur was der Browser gefahrlos anzeigt. Eine HTML- oder SVG-Datei liefe als
// Blob unter der Adresse der App und käme an deren ganzen Bestand — so etwas
// wird heruntergeladen, nie geöffnet.
const ANZEIGBAR = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export async function dateiOeffnen(uri: string, name: string): Promise<void> {
  const blob = await dateiLesen(uri);
  const url = blob && (await anzeigeUrl(uri));
  if (!blob || !url) return;
  const a = document.createElement('a');
  a.href = url;
  if (ANZEIGBAR.has(blob.type)) {
    a.target = '_blank';
    a.rel = 'noopener';
  } else {
    a.download = name;
  }
  document.body.appendChild(a);
  a.click();
  a.remove();
}
