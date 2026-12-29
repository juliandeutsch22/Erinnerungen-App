// aufraeumen.ts — wird ein Nutzer in der Konsole gelöscht, geht sein Bestand mit.
//
// Einmal täglich statt über den Lösch-Auslöser der Anmeldung: den gibt es nur
// in der alten Generation der Functions, und verpasst er einen Lauf, bliebe
// alles für immer liegen.
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

import { googleKonten, googleVergessen } from './google.js';
import { googleKontoVergessen } from './googleKonto.js';
import { icloudKonten, icloudVergessen } from './icloud.js';

export async function aufraeumen(): Promise<string[]> {
  const db = getFirestore();
  const orte = await Promise.all(['konten', 'plaene'].map((c) => db.collection(c).listDocuments()));
  const kennungen = [...new Set([...(await icloudKonten()), ...(await googleKonten()), ...orte.flat().map((d) => d.id), ...(await db.collection('geraete').get()).docs.map((d) => d.data().uid as string)])];
  const weg: string[] = [];
  for (let i = 0; i < kennungen.length; i += 100) {
    const teil = kennungen.slice(i, i + 100);
    const { users } = await getAuth().getUsers(teil.map((uid) => ({ uid })));
    const da = new Set(users.map((u) => u.uid));
    weg.push(...teil.filter((uid) => !da.has(uid)));
  }
  for (const uid of weg) {
    await getStorage().bucket().deleteFiles({ prefix: `konten/${uid}/`, force: true });
    await Promise.all([db.doc(`plaene/${uid}`).delete(), icloudVergessen(uid), googleKontoVergessen(uid).then(() => googleVergessen(uid))]);
    const geraete = await db.collection('geraete').where('uid', '==', uid).get();
    await Promise.all(geraete.docs.map((d) => d.ref.delete()));
    // Zuletzt: bricht vorher etwas ab, findet der nächste Lauf das Konto noch.
    await db.recursiveDelete(db.doc(`konten/${uid}`));
  }
  return weg;
}
