// server.web.ts — die Web-App spricht mit Firebase.
//
// Adresse und Schlüssel backt der Bau ein (.env.local bzw. der GitHub-Ablauf).
// Der Schlüssel ist öffentlich: was die Daten schützt, sind die Zugriffsregeln
// (firestore.rules, storage.rules), nicht seine Geheimhaltung.
import { initializeApp } from 'firebase/app';
import { type Auth, browserLocalPersistence, connectAuthEmulator, initializeAuth } from 'firebase/auth';
import {
  type Bytes, collection, connectFirestoreEmulator, doc, getDocsFromServer, initializeFirestore, limit, onSnapshot, orderBy, query, where,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { connectStorageEmulator, deleteObject, getBlob, getStorage, listAll, ref, uploadBytes } from 'firebase/storage';

import type { Ablage } from './idb';
import { type Server, ServerFehler } from './serverTyp';

const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '';
const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '';
const storageBucket = process.env.EXPO_PUBLIC_FIREBASE_BUCKET ?? '';
const REGION = 'europe-west3';

const app = apiKey && projectId ? initializeApp({ apiKey, projectId, storageBucket, authDomain: `${projectId}.firebaseapp.com` }, 'stoa') : null;
// Ohne Popup-Anmeldung: die lüde fremde Skripte nach, und Stoa kennt nur E-Mail
// und Passwort.
export const auth: Auth | null = app && initializeAuth(app, { persistence: browserLocalPersistence });
const db = app && initializeFirestore(app, {});
const speicher = app && getStorage(app);
const functions = app && getFunctions(app, REGION);
if (auth) auth.languageCode = 'de';
if (speicher) {
  speicher.maxOperationRetryTime = 20_000;
  speicher.maxUploadRetryTime = 300_000;
}
if (process.env.EXPO_PUBLIC_FIREBASE_EMULATOR === '1' && auth && db && speicher && functions) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(speicher, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

/** Dass jemand angemeldet ist, steht schon vor der ersten Antwort im Browser. */
export const sitzungDa = (): boolean => Object.keys(localStorage).some((k) => k.startsWith('firebase:authUser:'));

export function alsFehler(e: unknown): ServerFehler {
  if (e instanceof ServerFehler) return e;
  const { code = '', message = String(e) } = e as { code?: string; message?: string };
  const art = code.slice(code.indexOf('/') + 1);
  if (art === 'invalid-argument') return new ServerFehler('abgelehnt', message);
  if (/^(unauthenticated|permission-denied|unauthorized|user-token-expired|user-disabled|user-not-found|invalid-user-token)$/.test(art)) return new ServerFehler('anmeldung', message);
  return new ServerFehler('netz', message);
}

/** Ohne Frist hinge eine Anfrage im Funkloch minutenlang und mit ihr alles
 *  dahinter. Dateien dürfen länger brauchen. */
async function mitFrist<T>(ms: number, tun: () => Promise<T>): Promise<T> {
  if (!navigator.onLine) throw new ServerFehler('netz', 'offline');
  let uhr: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      tun(),
      new Promise<never>((_, schief) => {
        uhr = setTimeout(() => schief(new ServerFehler('netz', 'keine Antwort')), ms);
      }),
    ]);
  } catch (e) {
    throw alsFehler(e);
  } finally {
    clearTimeout(uhr);
  }
}

/** Ruft eine Function. */
export function rufen<T = unknown>(name: 'aendern' | 'plan' | 'push' | 'icloud' | 'google' | 'googleKonto', daten: object): Promise<T> {
  if (!functions) throw new ServerFehler('netz', 'kein Server eingerichtet');
  return mitFrist(name === 'icloud' || name === 'google' || name === 'googleKonto' ? 60_000 : 30_000, async () => (await httpsCallable<object, T>(functions, name)(daten)).data);
}

/** Meldet sich, sobald ein anderes Gerät etwas geschickt hat. */
export function beiNeuemStand(uid: string, tun: () => void): void {
  if (db) onSnapshot(doc(db, 'konten', uid), tun, () => {});
}

const ich = (): string => {
  const uid = auth?.currentUser?.uid;
  // Offline steht die Sitzung erst kurz nach dem Start wieder da.
  if (!uid) throw new ServerFehler(navigator.onLine ? 'anmeldung' : 'netz', 'keine Sitzung');
  return uid;
};
const datei = (name: string) => {
  if (!speicher) throw new ServerFehler('netz', 'kein Server eingerichtet');
  return ref(speicher, `konten/${ich()}/${name}`);
};
const nichtDa = (e: unknown) => (e as { code?: string }).code === 'storage/object-not-found';

type Dokument = { ablage: Ablage; id: string; geloescht: boolean; stand: number; daten?: string; gz?: Bytes };

/** Sehr lange Einträge liegen gepackt (functions/src/bestand.ts). */
async function auspacken(d: Dokument): Promise<Record<string, unknown>> {
  if (!d.gz) return JSON.parse(d.daten ?? '{}') as Record<string, unknown>;
  const strom = new Blob([d.gz.toUint8Array() as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'));
  return (await new Response(strom).json()) as Record<string, unknown>;
}

export const server: Server | null = db && {
  async senden(aenderungen) {
    await auth?.authStateReady();
    await rufen('aendern', { aenderungen });
  },
  holen(abStand, hoechstens) {
    return mitFrist(30_000, async () => {
      await auth?.authStateReady();
      // Ausdrücklich vom Server: `getDocs` antwortete offline mit „nichts Neues".
      const antwort = await getDocsFromServer(
        query(collection(db, 'konten', ich(), 'zeilen'), where('stand', '>', abStand), orderBy('stand'), limit(hoechstens)),
      );
      return Promise.all(
        antwort.docs.map(async (s) => {
          const d = s.data() as Dokument;
          return { ablage: d.ablage, id: d.id, geloescht: d.geloescht, stand: d.stand, daten: await auspacken(d) };
        }),
      );
    });
  },
  async dateiHochladen(name, blob) {
    await mitFrist(300_000, () =>
      uploadBytes(datei(name), blob, { contentType: blob.type || 'application/octet-stream', cacheControl: 'private, max-age=31536000' }),
    );
  },
  async dateiHolen(name) {
    return mitFrist(300_000, async () => {
      await auth?.authStateReady();
      return getBlob(datei(name));
    }).catch(() => null);
  },
  async dateienLoeschen(namen) {
    await mitFrist(60_000, () => Promise.all(namen.map((n) => deleteObject(datei(n)).catch((e: unknown) => (nichtDa(e) ? undefined : Promise.reject(e))))));
  },
  async dateienAuflisten(ordner) {
    return mitFrist(60_000, async () => (await listAll(datei(ordner))).items.map((i) => i.name));
  },
};
