// Die Serverseite der Web-App. Aufrufen kann sie nur, wer angemeldet ist.
import { initializeApp } from 'firebase-admin/app';
import { setGlobalOptions } from 'firebase-functions/v2';
import { HttpsError, onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { aufraeumen } from './aufraeumen.js';
import { aendern as bestandAendern, Unzulaessig } from './bestand.js';
import { google as googleRufen } from './google.js';
import { googleKonto as kontoRufen, googleZurueck as zurueck } from './googleKonto.js';
import { icloud as kalenderRufen } from './icloud.js';
import { geraetAbmelden, geraetAnmelden, planSetzen, schluessel, verschicken } from './mitteilungen.js';

initializeApp();
// `maxInstances` deckelt auch die Kosten, falls je etwas im Kreis läuft.
setGlobalOptions({ region: 'europe-west3', maxInstances: 5, memory: '256MiB', timeoutSeconds: 60 });

async function fuer<T>(anfrage: CallableRequest, tun: (uid: string) => Promise<T>): Promise<T> {
  const uid = anfrage.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'nicht angemeldet');
  try {
    return await tun(uid);
  } catch (e) {
    // Code 3: Firestore selbst nimmt den Inhalt nicht an (etwa Paket zu groß).
    if (e instanceof Unzulaessig || (e as { code?: unknown }).code === 3) throw new HttpsError('invalid-argument', (e as Error).message);
    console.error(e);
    throw new HttpsError('internal', 'intern');
  }
}

export const aendern = onCall((a) => fuer(a, (uid) => bestandAendern(uid, a.data?.aenderungen)));
export const plan = onCall((a) => fuer(a, (uid) => planSetzen(uid, a.data?.plan)));
export const push = onCall((a) =>
  fuer(a, async (uid) => {
    if (a.data?.was === 'schluessel') return { schluessel: await schluessel() };
    if (a.data?.was === 'anmelden') return geraetAnmelden(uid, a.data);
    if (a.data?.was === 'abmelden') return geraetAbmelden(uid, a.data.endpunkt);
    throw new Unzulaessig('unbekannt');
  }),
);

export const icloud = onCall((a) => fuer(a, (uid) => kalenderRufen(uid, a.data)));
export const google = onCall((a) => fuer(a, (uid) => googleRufen(uid, a.data)));
export const googleKonto = onCall((a) => fuer(a, (uid) => kontoRufen(uid, a.data, a.rawRequest.headers.origin ?? '')));
export const googleZurueck = onRequest(zurueck);

export const mitteilungen = onSchedule('* * * * *', async () => void (await verschicken()));
export const nachtputz = onSchedule({ schedule: '17 3 * * *', timeZone: 'Europe/Vienna', timeoutSeconds: 540 }, async () => {
  const weg = await aufraeumen();
  if (weg.length > 0) console.log(`${weg.length} gelöschte Konten aufgeräumt`);
});
