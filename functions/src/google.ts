// google.ts — Google-Kalender zum Lesen.
//
// Zu jedem Kalender gibt Google eine „Privatadresse im iCal-Format“ her: wer sie
// kennt, darf ihn lesen, sonst nichts. Zum Ändern braucht es eine Anmeldung bei
// Google (googleKonto.ts). Browsern antwortet die Adresse nicht — deshalb hier.
//
// Die Adresse ist ein Schlüssel. Sie liegt in `google/{uid}`, für die App gesperrt
// (firestore.rules), und geht nie wieder hinaus, außer an Google.
import { getFirestore } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';

import { Unzulaessig } from './bestand.js';

const PROBE = process.env.FUNCTIONS_EMULATOR === 'true';
const RECHNER = PROBE ? 'http://127.0.0.1:8099' : 'https://calendar.google.com';
const FRIST_MS = 45_000;
/** Eine Antwort der Functions fasst 32 MB; ein Kalender aus zwanzig Jahren hat ~5. */
const MAX_BYTES = 15_000_000;
const HOECHSTENS = 20;

type Kalender = { id: string; von: string; name: string; pfad: string };
/** `form`: das ist keine Kalenderadresse. `adresse`: Google kennt sie nicht (mehr).
 *  `gross`: passt nicht hindurch. */
type Art = 'form' | 'adresse' | 'gross' | 'viele' | 'netz';
class Fehler extends Error {
  constructor(readonly art: Art, text = '') {
    super(text);
  }
}

const summe = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 20);

/** Aus der eingefügten Adresse bleibt nur der Pfad, und nur einer genau dieser
 *  Form: so fragt der Server nie etwas anderes ab als Googles Kalender. */
export function adresse(roh: unknown): { pfad: string; von: string } | null {
  let url: URL;
  try {
    url = new URL(String(roh ?? '').trim().replace(/^webcal:/i, 'https:'));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port !== '' || !['calendar.google.com', 'www.google.com'].includes(url.hostname)) return null;
  const teile = /^\/calendar\/ical\/([^/]{3,300})\/(private-[\w-]{8,100}|public)\/(?:basic|full)\.ics$/.exec(url.pathname);
  if (!teile) return null;
  try {
    return { pfad: `/calendar/ical/${teile[1]}/${teile[2]}/basic.ics`, von: decodeURIComponent(teile[1]).toLowerCase() };
  } catch {
    return null;
  }
}

async function abrufen(pfad: string): Promise<{ ics: string; marke: string; name: string }> {
  let r: Response;
  const teile: Uint8Array[] = [];
  let bytes = 0;
  try {
    // Einer Weiterleitung folgen wir nicht: sie führte zur Anmeldeseite.
    r = await fetch(RECHNER + pfad, { redirect: 'manual', signal: AbortSignal.timeout(FRIST_MS), headers: { 'User-Agent': 'Stoa/1.0' } });
    if (r.status === 200 && r.body) {
      for await (const t of r.body as unknown as AsyncIterable<Uint8Array>) {
        bytes += t.length;
        if (bytes > MAX_BYTES) throw new Fehler('gross');
        teile.push(t);
      }
    } else await r.body?.cancel();
  } catch (e) {
    throw e instanceof Fehler ? e : new Fehler('netz', String((e as Error).message));
  }
  if (r.status === 429 || r.status >= 500) throw new Fehler('netz', `Google antwortet ${r.status}`);
  const ics = Buffer.concat(teile).toString('utf8');
  if (r.status !== 200 || !ics.includes('BEGIN:VCALENDAR')) throw new Fehler('adresse', `Status ${r.status}`);
  return {
    ics,
    // DTSTAMP trägt bei Google die Uhrzeit des Abrufs. Zählte sie mit, wäre jedes
    // Mal alles neu.
    marke: summe(ics.replace(/^DTSTAMP.*\r?\n/gm, '')),
    name: (/^X-WR-CALNAME:(.*(?:\r?\n[ \t].*)*)/m.exec(ics)?.[1] ?? '').replace(/\r?\n[ \t]/g, '').replace(/\\([,;\\])/g, '$1').trim().slice(0, 200),
  };
}

const ref = (uid: string) => getFirestore().doc(`google/${uid}`);
const aus = (d: FirebaseFirestore.DocumentSnapshot): Kalender[] => (d.data()?.kalender as Kalender[] | undefined) ?? [];
const zeigbar = (da: Kalender[]) => ({ kalender: da.map(({ id, von, name }) => ({ id, von, name })) });

/** Daneben liegt vielleicht eine Google-Anmeldung (googleKonto.ts): die bleibt. */
const aendere = (uid: string, tun: (da: Kalender[]) => Kalender[]) =>
  getFirestore().runTransaction(async (t) => {
    const da = await t.get(ref(uid));
    const neu = tun(aus(da));
    const { kalender: _, ...sonst } = da.data() ?? {};
    if (neu.length === 0 && Object.keys(sonst).length === 0) t.delete(ref(uid));
    else t.set(ref(uid), { kalender: neu }, { merge: true });
    return zeigbar(neu);
  });

async function tun(uid: string, d: Record<string, unknown> | undefined): Promise<object> {
  switch (d?.was) {
    case 'liste':
      return zeigbar(aus(await ref(uid).get()));
    case 'dazu': {
      const a = adresse(d.adresse);
      if (!a) throw new Fehler('form');
      const { name } = await abrufen(a.pfad);
      // Aus dem Kalender, nicht aus der Adresse: wird sie bei Google erneuert,
      // bleibt es derselbe Kalender.
      const neu: Kalender = { id: `google-${summe(a.von)}`, von: a.von, name: name || a.von, pfad: a.pfad };
      const r = await aendere(uid, (da) => {
        if (da.some((k) => k.id === neu.id)) return da.map((k) => (k.id === neu.id ? neu : k));
        if (da.length >= HOECHSTENS) throw new Fehler('viele');
        return [...da, neu];
      });
      return { ...r, neu: neu.id };
    }
    case 'weg':
      return aendere(uid, (da) => da.filter((k) => k.id !== d.id));
    case 'holen': {
      const k = aus(await ref(uid).get()).find((x) => x.id === d.id);
      if (!k) throw new Unzulaessig('kein solcher Kalender');
      const { ics, marke } = await abrufen(k.pfad);
      return marke === d.marke ? { gleich: true } : { marke, ics };
    }
    default:
      throw new Unzulaessig('unbekannt');
  }
}

/** Erwartbares kommt als Antwort zurück, nicht als Absturz. Der Grund bleibt im
 *  Protokoll — die Adresse steht dort nie. */
export async function google(uid: string, d: Record<string, unknown> | undefined): Promise<object> {
  try {
    return await tun(uid, d);
  } catch (e) {
    if (!(e instanceof Fehler)) throw e;
    if (e.message) console.warn('google', d?.was, e.message);
    return { fehler: e.art };
  }
}

export const googleVergessen = (uid: string) => ref(uid).delete();
export const googleKonten = async (): Promise<string[]> => (await getFirestore().collection('google').listDocuments()).map((x) => x.id);
