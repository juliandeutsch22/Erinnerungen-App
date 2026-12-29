// bestand.ts — der einzige Weg, etwas in den Bestand eines Kontos zu schreiben.
//
// Lesen darf die App unmittelbar (firestore.rules), schreiben nur hierüber: der
// Stand-Zähler darf keine Lücke und keine Dopplung haben, sonst übersieht ein
// Gerät etwas. Zusammengeführt wird FELDWEISE: Titel am Rechner und Datum am
// Telefon geändert — beides bleibt.
import { getFirestore, type DocumentReference } from 'firebase-admin/firestore';
import { gunzipSync, gzipSync } from 'node:zlib';

export const ABLAGEN = [
  'lists', 'tasks', 'notes', 'chats', 'chatMessages', 'documents', 'journal',
  'people', 'eventPeople', 'photos', 'events', 'einstellungen', 'schlummer', 'folders', 'buchungen',
];

/** Dieser Inhalt geht nie durch, auch nicht beim nächsten Versuch. */
export class Unzulaessig extends Error {}

type Daten = Record<string, unknown>;
type Aenderung = { ablage: string; id: string; felder?: Daten; weg?: string[]; neu?: boolean; geloescht?: boolean };

const istObjekt = (w: unknown): w is Daten => typeof w === 'object' && w !== null && !Array.isArray(w);

function pruefen(roh: unknown): Aenderung[] {
  if (!Array.isArray(roh) || roh.length > 500) throw new Unzulaessig('keine Liste von höchstens 500 Änderungen');
  for (const a of roh) {
    if (!istObjekt(a) || !ABLAGEN.includes(a.ablage as string)) throw new Unzulaessig('unbekannte Ablage');
    if (typeof a.id !== 'string' || a.id.length < 1 || a.id.length > 300) throw new Unzulaessig('unzulässige Kennung');
    if (a.felder !== undefined && !istObjekt(a.felder)) throw new Unzulaessig('felder ist kein Objekt');
    if (a.weg !== undefined && !(Array.isArray(a.weg) && a.weg.every((w) => typeof w === 'string'))) throw new Unzulaessig('weg ist keine Liste');
  }
  return roh as Aenderung[];
}

// Als JSON-Text, nicht als Firestore-Felder: Listen in Listen kann Firestore
// nicht, und jedes Feld zu indizieren kostete nur. Ein Eintrag fasst dort 1 MB;
// sehr lange Texte liegen deshalb gepackt.
const GEPACKT_AB = 700_000;
const GRENZE = 1_000_000;
export function einpacken(daten: Daten): { daten: string } | { gz: Buffer } {
  const text = JSON.stringify(daten);
  if (Buffer.byteLength(text) <= GEPACKT_AB) return { daten: text };
  const gz = gzipSync(text);
  if (gz.length > GRENZE) throw new Unzulaessig('Eintrag zu groß');
  return { gz };
}
export const auspacken = (d: { daten?: string; gz?: Uint8Array }): Daten =>
  JSON.parse(d.gz ? gunzipSync(d.gz).toString() : (d.daten ?? '{}')) as Daten;

export async function aendern(uid: string, roh: unknown): Promise<number> {
  const aenderungen = pruefen(roh);
  const db = getFirestore();
  const konto = db.doc(`konten/${uid}`);
  const ref = (a: Aenderung): DocumentReference => konto.collection('zeilen').doc(`${a.ablage}~${encodeURIComponent(a.id)}`);

  return db.runTransaction(async (t) => {
    // Das Konto-Dokument ist die Sperre: gleichzeitige Pakete gehen nacheinander.
    const da = await t.get(konto);
    let stand = (da.data()?.stand as number | undefined) ?? 0;
    if (aenderungen.length === 0) return stand;

    const refs = new Map(aenderungen.map((a) => [ref(a).path, ref(a)]));
    const jetzt = new Map<string, { daten: Daten; geloescht: boolean }>();
    for (const s of await t.getAll(...refs.values())) {
      const d = s.data();
      if (d) jetzt.set(s.ref.path, { daten: auspacken(d), geloescht: d.geloescht === true });
    }

    const neu = new Map<string, FirebaseFirestore.DocumentData>();
    for (const a of aenderungen) {
      const pfad = ref(a).path;
      const alt = jetzt.get(pfad);
      const lebt = alt !== undefined && !alt.geloescht;
      let zeile: { daten: Daten; geloescht: boolean };
      // Gelöschtes bleibt als leere Zeile stehen, sonst brächte ein Gerät, das
      // lange offline war, es wieder zurück.
      if (a.geloescht) zeile = { daten: {}, geloescht: true };
      // Endgültig Gelöschtes lebt durch eine späte Änderung nicht wieder auf —
      // nur durch ausdrückliches Neuanlegen.
      else if (!a.neu && !lebt) continue;
      else {
        const daten: Daten = lebt ? { ...alt.daten } : {};
        for (const w of a.weg ?? []) delete daten[w];
        zeile = { daten: { ...daten, ...a.felder }, geloescht: false };
      }
      stand += 1;
      jetzt.set(pfad, zeile);
      neu.set(pfad, { ablage: a.ablage, id: a.id, geloescht: zeile.geloescht, stand, ...einpacken(zeile.daten) });
    }
    if (neu.size === 0) return stand;
    for (const [pfad, d] of neu) t.set(refs.get(pfad)!, d);
    t.set(konto, { stand });
    return stand;
  });
}
