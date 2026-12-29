// icloud.ts — der Weg zum iPhone-Kalender.
//
// Ein Browser kommt an den Kalender im iPhone nicht heran. Der liegt aber auch bei
// iCloud, und dort lässt Apple andere Programme über CalDAV (RFC 4791) hinein: mit
// einem app-spezifischen Passwort, das nur dafür gilt und das man bei Apple
// jederzeit widerruft. Apples Server antwortet Browsern nicht — deshalb hier.
//
// Das Gespräch selbst führt dav.ts. Die Zugangsdaten liegen in `icloud/{uid}`, für
// die App gesperrt (firestore.rules): sie gehen nie wieder hinaus, außer an Apple.
import { getFirestore } from 'firebase-admin/firestore';

import { alle, baum, type Bitte, erstes, Fehler, frage, liste, mitTerminen, propfind, type Weg } from './dav.js';

const PROBE = process.env.FUNCTIONS_EMULATOR === 'true';
const ANFANG = PROBE ? 'http://127.0.0.1:8099' : 'https://caldav.icloud.com';

type Zugang = { benutzer: string; kennwort: string; heim: string };

/** Das Passwort geht nur an Apple, auch wenn eine Antwort woandershin zeigt. */
export function istApple(url: URL): boolean {
  if (PROBE) return url.origin === ANFANG;
  return url.protocol === 'https:' && url.port === '' && url.hostname.endsWith('.icloud.com');
}

const weg = (z: Zugang): Weg => ({
  wer: 'Apple',
  ausweis: `Basic ${Buffer.from(`${z.benutzer}:${z.kennwort}`).toString('base64')}`,
  heim: z.heim,
  erlaubt: istApple,
});

/** Vom Anmeldenamen zum Ort der Kalender: der liegt je Konto auf einem anderen
 *  Rechner (pNN-caldav.icloud.com). */
async function finden(z: Pick<Zugang, 'benutzer' | 'kennwort'>): Promise<string> {
  const w = weg({ ...z, heim: `${ANFANG}/` });
  const schritt = async (url: string, was: string) => {
    const r = await frage(w, 'PROPFIND', url, propfind(was), { Depth: '0' });
    // Manche Fassungen weisen Falsches mit 403 ab statt mit 401.
    if (r.status === 403) throw new Fehler('kennwort');
    const href = r.status === 207 ? erstes(baum(r.text), 'propstat', 'prop', 'href')?.text.trim() : undefined;
    if (!href) throw new Fehler('netz', `kein Ort für ${was}`);
    return new URL(href, r.url).href;
  };
  const ich = await schritt(`${ANFANG}/`, '<D:current-user-principal/>');
  const heim = new URL(await schritt(ich, '<C:calendar-home-set/>'));
  if (!istApple(heim)) throw new Fehler('netz', 'fremde Adresse');
  if (!heim.pathname.endsWith('/')) heim.pathname += '/';
  return heim.href;
}

// ─── Was die App rufen kann ─────────────────────────────────────────────────

const ref = (uid: string) => getFirestore().doc(`icloud/${uid}`);

async function kalender(w: Weg) {
  const da = await liste(
    w,
    'PROPFIND',
    w.heim,
    propfind('<D:resourcetype/><D:displayname/><A:calendar-color/><S:getctag/><D:sync-token/><C:supported-calendar-component-set/><D:current-user-privilege-set/>'),
    '1',
  );
  return da.flatMap(({ pfad, prop }) => {
    const arten = erstes(prop, 'resourcetype')?.kinder.map((k) => k.name) ?? [];
    // Abonnierte Kalender liegen nicht bei Apple, dort steht nur ihre Adresse.
    if (!arten.includes('calendar') || arten.includes('subscribed')) return [];
    // Erinnerungslisten sehen von außen genauso aus.
    const sorten = alle(prop, 'comp').map((k) => k.wert);
    if (sorten.length > 0 && !sorten.includes('VEVENT')) return [];
    const rechte = prop.kinder.find((k) => k.name === 'current-user-privilege-set');
    const darf = !rechte || ['write', 'write-content', 'all'].some((r) => alle(rechte, r).length > 0);
    const farbe = erstes(prop, 'calendar-color')?.text.trim() ?? '';
    return [{
      id: pfad,
      name: erstes(prop, 'displayname')?.text.trim() || 'Kalender',
      farbe: /^#[0-9a-f]{6}/i.test(farbe) ? farbe.slice(0, 7) : null,
      schreibbar: darf,
      // Ändert sich mit jedem Termin darin. Fehlt sie, sieht die App jedes Mal nach.
      marke: (erstes(prop, 'getctag')?.text || erstes(prop, 'sync-token')?.text || '').trim() || null,
    }];
  });
}

async function tun(uid: string, d: Bitte): Promise<object> {
  if (d?.was === 'verbinden') {
    const benutzer = String(d.benutzer ?? '').trim().toLowerCase();
    const kennwort = String(d.kennwort ?? '').replace(/\s/g, '');
    if (!/^[^\s:@]+@[^\s:@]+$/.test(benutzer) || !kennwort || kennwort.length > 100) throw new Fehler('kennwort');
    const heim = await finden({ benutzer, kennwort });
    const z = { benutzer, kennwort, heim };
    const da = await kalender(weg(z));
    await ref(uid).set(z);
    return { benutzer, kalender: da };
  }
  if (d?.was === 'trennen') {
    await ref(uid).delete();
    return {};
  }
  const z = (await ref(uid).get()).data() as Zugang | undefined;
  if (!z) throw new Fehler('getrennt');
  if (d?.was === 'kalender') return { benutzer: z.benutzer, kalender: await kalender(weg(z)) };
  return mitTerminen(weg(z), d);
}

/** Erwartbares kommt als Antwort zurück, nicht als Absturz: die App soll
 *  unterscheiden können, ob sie warten, fragen oder aufgeben muss. */
export async function icloud(uid: string, d: Bitte): Promise<object> {
  try {
    return await tun(uid, d);
  } catch (e) {
    if (!(e instanceof Fehler)) throw e;
    if (e.art === 'netz' || e.art === 'abgelehnt') console.warn('icloud', d?.was, e.message);
    return { fehler: e.art, ...(e.message ? { grund: e.message } : {}) };
  }
}

export const icloudVergessen = (uid: string) => ref(uid).delete();
export const icloudKonten = async (): Promise<string[]> => (await getFirestore().collection('icloud').listDocuments()).map((x) => x.id);
