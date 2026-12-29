// icloud.ts — der Weg zum iPhone-Kalender.
//
// Ein Browser kommt an den Kalender im iPhone nicht heran. Der liegt aber auch bei
// iCloud, und dort lässt Apple andere Programme über CalDAV (RFC 4791) hinein: mit
// einem app-spezifischen Passwort, das nur dafür gilt und das man bei Apple
// jederzeit widerruft. Apples Server antwortet Browsern nicht — deshalb hier.
//
// Diese Seite reicht nur durch. Was in den Terminen steht, versteht die App
// (src/data/web/ical.ts), und nichts davon wird hier aufgehoben. Die Zugangsdaten
// liegen in `icloud/{uid}`, für die App gesperrt (firestore.rules): sie gehen nie
// wieder hinaus, außer an Apple.
import { getFirestore } from 'firebase-admin/firestore';
import { SaxesParser } from 'saxes';

import { Unzulaessig } from './bestand.js';

const PROBE = process.env.FUNCTIONS_EMULATOR === 'true';
const ANFANG = PROBE ? 'http://127.0.0.1:8099' : 'https://caldav.icloud.com';
const FRIST_MS = 25_000;
const MAX_ICS = 1_000_000;

type Zugang = { benutzer: string; kennwort: string; heim: string };
/** `getrennt`: nicht verbunden. `kennwort`: von Apple abgewiesen. `konflikt`: der
 *  Termin ist inzwischen ein anderer. `abgelehnt`: geht auch später nicht. */
type Art = 'getrennt' | 'kennwort' | 'konflikt' | 'abgelehnt' | 'netz';
class Fehler extends Error {
  constructor(readonly art: Art, text = '') {
    super(text);
  }
}

// ─── XML ────────────────────────────────────────────────────────────────────

type Knoten = { name: string; text: string; kinder: Knoten[]; /** Das Attribut `name`: `<comp name="VEVENT"/>` */ wert?: string };

/** Steuerzeichen (aus eingefügtem Text in Notizen) verbietet XML. Apple schickt sie
 *  trotzdem, und eines davon machte die ganze Antwort unlesbar. */
const ohneSteuerzeichen = (xml: string) =>
  xml
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&#(?:x0*([0-9a-f]+)|0*(\d+));/gi, (ganz, hex?: string, zahl?: string) => {
      const n = hex ? parseInt(hex, 16) : Number(zahl);
      return n >= 32 || n === 9 || n === 10 || n === 13 ? ganz : '';
    });

function baum(xml: string): Knoten {
  const wurzel: Knoten = { name: '', text: '', kinder: [] };
  const weg = [wurzel];
  const p = new SaxesParser({ xmlns: true });
  p.on('opentag', (t) => {
    const k: Knoten = { name: t.local, text: '', kinder: [], wert: t.attributes.name?.value };
    weg.at(-1)!.kinder.push(k);
    weg.push(k);
  });
  p.on('closetag', () => void weg.pop());
  p.on('text', (t) => void (weg.at(-1)!.text += t));
  p.on('cdata', (t) => void (weg.at(-1)!.text += t));
  p.on('error', (e) => {
    throw new Fehler('netz', `unlesbare Antwort: ${e.message}`);
  });
  p.write(ohneSteuerzeichen(xml)).close();
  return wurzel;
}
const alle = (k: Knoten, name: string): Knoten[] => k.kinder.flatMap((x) => (x.name === name ? [x] : alle(x, name)));
const erstes = (k: Knoten, ...weg: string[]): Knoten | undefined => weg.reduce<Knoten | undefined>((da, name) => da && alle(da, name)[0], k);

/** Je Eintrag der Antwort: sein Pfad und nur die Angaben, die es wirklich gibt. */
function antworten(xml: string): { pfad: string; prop: Knoten }[] {
  return alle(baum(xml), 'response').flatMap((r) => {
    const pfad = erstes(r, 'href')?.text.trim();
    const da = r.kinder.filter((k) => k.name === 'propstat' && / 2\d\d\b/.test(erstes(k, 'status')?.text ?? ' 200'));
    if (!pfad || da.length === 0) return [];
    return [{ pfad: new URL(pfad, ANFANG).pathname, prop: { name: 'prop', text: '', kinder: da.flatMap((k) => erstes(k, 'prop')?.kinder ?? []) } }];
  });
}
const maskiert = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ─── Anfragen ───────────────────────────────────────────────────────────────

/** Das Passwort geht nur an Apple, auch wenn eine Antwort woandershin zeigt. */
export function istApple(url: URL): boolean {
  if (PROBE) return url.origin === ANFANG;
  return url.protocol === 'https:' && url.port === '' && url.hostname.endsWith('.icloud.com');
}

async function frage(z: Pick<Zugang, 'benutzer' | 'kennwort'>, methode: string, wohin: string, inhalt?: string, kopf: Record<string, string> = {}): Promise<{ status: number; text: string; url: string; etag: string }> {
  let url = new URL(wohin);
  for (let i = 0; i < 5; i += 1) {
    if (!istApple(url)) throw new Fehler('netz', 'fremde Adresse');
    let r: Response;
    let text: string;
    try {
      r = await fetch(url, {
        method: methode,
        body: inhalt,
        // Weiterleitungen von Hand: `fetch` machte aus PROPFIND sonst ein GET.
        redirect: 'manual',
        signal: AbortSignal.timeout(FRIST_MS),
        headers: {
          Authorization: `Basic ${Buffer.from(`${z.benutzer}:${z.kennwort}`).toString('base64')}`,
          'User-Agent': 'Stoa/1.0',
          ...(inhalt && !kopf['Content-Type'] ? { 'Content-Type': 'application/xml; charset=utf-8' } : {}),
          ...kopf,
        },
      });
      text = await r.text();
    } catch (e) {
      throw new Fehler('netz', String((e as Error).message));
    }
    const ziel = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && ziel) {
      url = new URL(ziel, url);
      continue;
    }
    if (r.status === 401) throw new Fehler('kennwort');
    if (r.status === 429 || r.status >= 500) throw new Fehler('netz', `Apple antwortet ${r.status}`);
    return { status: r.status, text, url: url.href, etag: r.headers.get('etag') ?? '' };
  }
  throw new Fehler('netz', 'zu viele Weiterleitungen');
}

const NS = 'xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:S="http://calendarserver.org/ns/" xmlns:A="http://apple.com/ns/ical/"';
const propfind = (props: string) => `<?xml version="1.0" encoding="utf-8"?><D:propfind ${NS}><D:prop>${props}</D:prop></D:propfind>`;

async function liste(z: Zugang, methode: 'PROPFIND' | 'REPORT', pfad: string, inhalt: string, tiefe: '0' | '1'): Promise<ReturnType<typeof antworten>> {
  const r = await frage(z, methode, new URL(pfad, z.heim).href, inhalt, { Depth: tiefe });
  if (r.status !== 207) throw new Fehler(r.status === 404 || r.status === 410 ? 'konflikt' : 'abgelehnt', `${methode} ${r.status}`);
  return antworten(r.text);
}

/** Vom Anmeldenamen zum Ort der Kalender: der liegt je Konto auf einem anderen
 *  Rechner (pNN-caldav.icloud.com). */
async function finden(z: Pick<Zugang, 'benutzer' | 'kennwort'>): Promise<string> {
  const schritt = async (url: string, was: string) => {
    const r = await frage(z, 'PROPFIND', url, propfind(was), { Depth: '0' });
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

async function kalender(z: Zugang) {
  const da = await liste(
    z,
    'PROPFIND',
    z.heim,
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

const etagVon = (prop: Knoten) => erstes(prop, 'getetag')?.text.trim() ?? '';

/** Der Dateiname, gleich ob Apple ihn mit `%40` oder mit `@` schreibt. */
const letztes = (pfad: string) => pfad.slice(pfad.lastIndexOf('/') + 1);
const schluessel = (pfad: string) => {
  try {
    return decodeURIComponent(letztes(pfad));
  } catch {
    return letztes(pfad);
  }
};

/** Alles, was in einem Kalender liegt — nur Pfad und Fassung. */
async function inhalt(z: Zugang, pfad: string) {
  const filter = '<C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT"/></C:comp-filter></C:filter>';
  // Der Kalender selbst steht bei Apple mit in der Liste.
  const termine = (da: ReturnType<typeof antworten>) =>
    da.filter((x) => !x.pfad.endsWith('/') && `${x.pfad}/` !== pfad).map((x) => ({ id: pfad + letztes(x.pfad), etag: etagVon(x.prop) }));
  let da: { id: string; etag: string }[] = [];
  try {
    da = termine(await liste(z, 'REPORT', pfad, `<?xml version="1.0" encoding="utf-8"?><C:calendar-query ${NS}><D:prop><D:getetag/></D:prop>${filter}</C:calendar-query>`, '1'));
  } catch (e) {
    if (!(e instanceof Fehler) || e.art !== 'abgelehnt') throw e;
  }
  // Abgelehnt oder leer: noch einmal schlicht nach dem Inhalt des Ordners fragen,
  // bevor ein voller Kalender als leer gilt.
  return da.length > 0 ? da : termine(await liste(z, 'PROPFIND', pfad, propfind('<D:getetag/>'), '1'));
}

type Datei = { id: string; etag: string; ics: string };

/** Die Dateien selbst. `offen`: gibt es, ließen sich aber nicht holen — die App
 *  fragt danach wieder, statt sie für erledigt zu halten. */
async function holen(z: Zugang, pfade: string[]): Promise<{ da: Datei[]; offen: string[] }> {
  if (pfade.length === 0) return { da: [], offen: [] };
  const ordner = pfade[0].slice(0, pfade[0].lastIndexOf('/') + 1);
  const gefragt = new Map(pfade.map((p) => [schluessel(p), p]));
  const da: Datei[] = [];
  try {
    const antwort = await liste(
      z,
      'REPORT',
      ordner,
      `<?xml version="1.0" encoding="utf-8"?><C:calendar-multiget ${NS}><D:prop><D:getetag/><C:calendar-data/></D:prop>${pfade.map((p) => `<D:href>${maskiert(p)}</D:href>`).join('')}</C:calendar-multiget>`,
      '1',
    );
    for (const { pfad, prop } of antwort) {
      const ics = erstes(prop, 'calendar-data')?.text;
      const id = gefragt.get(schluessel(pfad));
      if (!ics?.trim() || !id) continue;
      da.push({ id, etag: etagVon(prop), ics });
      gefragt.delete(schluessel(pfad));
    }
  } catch (e) {
    // Ein ganzes Paket scheitert auch an einer einzigen Datei darin.
    if (!(e instanceof Fehler) || (e.art !== 'abgelehnt' && e.art !== 'konflikt')) throw e;
  }
  // Was im Paket fehlt, einzeln.
  const rest = [...gefragt.values()];
  const offen: string[] = [];
  await Promise.all(Array.from({ length: Math.min(6, rest.length) }, async () => {
    for (let p = rest.shift(); p !== undefined; p = rest.shift()) {
      const r = await frage(z, 'GET', new URL(p, z.heim).href);
      // Auch Unlesbares geht mit: die App zählt es und fragt nicht jede Minute danach.
      if (r.status === 200 && r.text.trim()) da.push({ id: p, etag: r.etag, ics: r.text });
      else if (r.status !== 404 && r.status !== 410) offen.push(p);
    }
  }));
  if (offen.length > 0) console.warn('icloud', 'holen', `${offen.length} von ${pfade.length} offen`);
  return { da, offen };
}

/** `etag` null = neu; nie wird etwas überschrieben, das die App nicht kennt. */
async function schreiben(z: Zugang, pfad: string, ics: string, etag: string | null) {
  const r = await frage(z, 'PUT', new URL(pfad, z.heim).href, ics, {
    'Content-Type': 'text/calendar; charset=utf-8',
    ...(etag ? { 'If-Match': etag } : { 'If-None-Match': '*' }),
  });
  if ([404, 409, 410, 412].includes(r.status)) throw new Fehler('konflikt', `PUT ${r.status}`);
  if (r.status >= 300) throw new Fehler('abgelehnt', `PUT ${r.status}`);
  // Apple schreibt manches um: gelten soll, was wirklich dort liegt.
  return { da: (await holen(z, [pfad])).da[0] ?? null };
}

async function loeschen(z: Zugang, pfad: string, etag: string | null) {
  const r = await frage(z, 'DELETE', new URL(pfad, z.heim).href, undefined, etag ? { 'If-Match': etag } : {});
  if (r.status === 412) throw new Fehler('konflikt');
  if (r.status >= 300 && r.status !== 404 && r.status !== 410) throw new Fehler('abgelehnt', `DELETE ${r.status}`);
}

type Bitte = Record<string, unknown> | undefined;

async function tun(uid: string, d: Bitte): Promise<object> {
  if (d?.was === 'verbinden') {
    const benutzer = String(d.benutzer ?? '').trim().toLowerCase();
    const kennwort = String(d.kennwort ?? '').replace(/\s/g, '');
    if (!/^[^\s:@]+@[^\s:@]+$/.test(benutzer) || !kennwort || kennwort.length > 100) throw new Fehler('kennwort');
    const heim = await finden({ benutzer, kennwort });
    const z = { benutzer, kennwort, heim };
    const da = await kalender(z);
    await ref(uid).set(z);
    return { benutzer, kalender: da };
  }
  if (d?.was === 'trennen') {
    await ref(uid).delete();
    return {};
  }
  const z = (await ref(uid).get()).data() as Zugang | undefined;
  if (!z) throw new Fehler('getrennt');
  const heimPfad = new URL(z.heim).pathname;
  /** Nur Pfade im eigenen Kalenderordner — der Rechner steht ohnehin fest. */
  const pfad = (w: unknown): string => {
    const p = typeof w === 'string' && w.length <= 2000 ? new URL(w, z.heim) : null;
    if (!p || p.origin !== new URL(z.heim).origin || !p.pathname.startsWith(heimPfad) || p.search || p.hash) throw new Unzulaessig('kein Pfad im eigenen Kalender');
    return p.pathname;
  };
  /** Der Pfad eines ganzen Kalenders endet mit „/": der wird hier nie angefasst. */
  const termin = (w: unknown): string => {
    const p = pfad(w);
    if (p.endsWith('/')) throw new Unzulaessig('kein Termin');
    return p;
  };
  const etag = typeof d?.etag === 'string' && d.etag ? d.etag.replace(/[\r\n]/g, '') : null;
  switch (d?.was) {
    case 'kalender':
      return { benutzer: z.benutzer, kalender: await kalender(z) };
    case 'inhalt':
      return { da: await inhalt(z, pfad(d.kalender)) };
    case 'holen':
      if (!Array.isArray(d.pfade) || d.pfade.length > 100) throw new Unzulaessig('höchstens 100 Pfade');
      return holen(z, d.pfade.map(termin));
    case 'schreiben':
      if (typeof d.ics !== 'string' || d.ics.length > MAX_ICS) throw new Unzulaessig('kein Termin');
      return schreiben(z, termin(d.pfad), d.ics, etag);
    case 'loeschen':
      await loeschen(z, termin(d.pfad), etag);
      return {};
    default:
      throw new Unzulaessig('unbekannt');
  }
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
