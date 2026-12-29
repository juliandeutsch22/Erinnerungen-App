// dav.ts — so viel CalDAV (RFC 4791), wie Stoa für fremde Kalender braucht. Gleich
// für iCloud und Google; wer sich wie ausweist, steht in icloud.ts und google.ts.
//
// Diese Seite reicht nur durch. Was in den Terminen steht, versteht die App
// (src/data/web/ical.ts), und nichts davon wird hier aufgehoben.
import { SaxesParser } from 'saxes';

import { Unzulaessig } from './bestand.js';

const FRIST_MS = 25_000;
const MAX_ICS = 1_000_000;

/** Wohin und womit. */
export type Weg = {
  wer: string;
  /** Kopfzeile `Authorization`. */
  ausweis: string;
  /** Der Ordner, in dem alle Kalender liegen. */
  heim: string;
  /** Der Ausweis geht nur dorthin, auch wenn eine Antwort woandershin zeigt. */
  erlaubt: (url: URL) => boolean;
  schautSelbst?: boolean;
};

/** `getrennt`: nicht verbunden. `kennwort`: abgewiesen, es braucht eine neue
 *  Anmeldung. `konflikt`: der Termin ist inzwischen ein anderer. `abgelehnt`: geht
 *  auch später nicht. */
export type Art = 'getrennt' | 'kennwort' | 'konflikt' | 'abgelehnt' | 'netz';
export class Fehler extends Error {
  constructor(readonly art: Art, text = '') {
    super(text);
  }
}

// ─── XML ────────────────────────────────────────────────────────────────────

export type Knoten = { name: string; text: string; kinder: Knoten[]; /** Das Attribut `name`: `<comp name="VEVENT"/>` */ wert?: string };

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

export function baum(xml: string): Knoten {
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
export const alle = (k: Knoten, name: string): Knoten[] => k.kinder.flatMap((x) => (x.name === name ? [x] : alle(x, name)));
export const erstes = (k: Knoten, ...weg: string[]): Knoten | undefined => weg.reduce<Knoten | undefined>((da, name) => da && alle(da, name)[0], k);

/** Je Eintrag der Antwort: sein Pfad und nur die Angaben, die es wirklich gibt. */
function antworten(xml: string, basis: string): { pfad: string; prop: Knoten }[] {
  return alle(baum(xml), 'response').flatMap((r) => {
    const pfad = erstes(r, 'href')?.text.trim();
    const da = r.kinder.filter((k) => k.name === 'propstat' && / 2\d\d\b/.test(erstes(k, 'status')?.text ?? ' 200'));
    if (!pfad || da.length === 0) return [];
    return [{ pfad: new URL(pfad, basis).pathname, prop: { name: 'prop', text: '', kinder: da.flatMap((k) => erstes(k, 'prop')?.kinder ?? []) } }];
  });
}
const maskiert = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ─── Anfragen ───────────────────────────────────────────────────────────────

export async function frage(w: Weg, methode: string, wohin: string, inhalt?: string, kopf: Record<string, string> = {}): Promise<{ status: number; text: string; url: string; etag: string }> {
  let url = new URL(wohin);
  for (let i = 0; i < 5; i += 1) {
    if (!w.erlaubt(url)) throw new Fehler('netz', 'fremde Adresse');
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
          Authorization: w.ausweis,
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
    // Google sagt „zu viel auf einmal“ und „noch nicht eingeschaltet“ mit 403.
    const spaeter = r.status === 429 || r.status >= 500 || (r.status === 403 && /rateLimitExceeded|quotaExceeded|accessNotConfigured|SERVICE_DISABLED/i.test(text));
    if (spaeter) throw new Fehler('netz', `${w.wer} antwortet ${r.status}`);
    return { status: r.status, text, url: url.href, etag: r.headers.get('etag') ?? '' };
  }
  throw new Fehler('netz', 'zu viele Weiterleitungen');
}

const NS = 'xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:S="http://calendarserver.org/ns/" xmlns:A="http://apple.com/ns/ical/"';
export const propfind = (props: string) => `<?xml version="1.0" encoding="utf-8"?><D:propfind ${NS}><D:prop>${props}</D:prop></D:propfind>`;

export async function liste(w: Weg, methode: 'PROPFIND' | 'REPORT', pfad: string, inhalt: string, tiefe: '0' | '1'): Promise<ReturnType<typeof antworten>> {
  const r = await frage(w, methode, new URL(pfad, w.heim).href, inhalt, { Depth: tiefe });
  if (r.status !== 207) throw new Fehler(r.status === 404 || r.status === 410 ? 'konflikt' : 'abgelehnt', `${methode} ${r.status}`);
  return antworten(r.text, r.url);
}

const etagVon = (prop: Knoten) => erstes(prop, 'getetag')?.text.trim() ?? '';

/** Der Dateiname, gleich ob der Server ihn mit `%40` oder mit `@` schreibt. */
const letztes = (pfad: string) => pfad.slice(pfad.lastIndexOf('/') + 1);
const entziffert = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const schluessel = (pfad: string) => entziffert(letztes(pfad));

/** Alles, was in einem Kalender liegt — nur Pfad und Fassung. */
export async function inhalt(w: Weg, pfad: string) {
  const filter = '<C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT"/></C:comp-filter></C:filter>';
  // Der Kalender selbst steht oft mit in der Liste.
  const selbst = entziffert(pfad);
  const termine = (da: ReturnType<typeof antworten>) =>
    da.filter((x) => !x.pfad.endsWith('/') && `${entziffert(x.pfad)}/` !== selbst).map((x) => ({ id: pfad + letztes(x.pfad), etag: etagVon(x.prop) }));
  let da: { id: string; etag: string }[] = [];
  try {
    da = termine(await liste(w, 'REPORT', pfad, `<?xml version="1.0" encoding="utf-8"?><C:calendar-query ${NS}><D:prop><D:getetag/></D:prop>${filter}</C:calendar-query>`, '1'));
  } catch (e) {
    if (!(e instanceof Fehler) || e.art !== 'abgelehnt') throw e;
  }
  // Abgelehnt oder leer: noch einmal schlicht nach dem Inhalt des Ordners fragen,
  // bevor ein voller Kalender als leer gilt.
  return da.length > 0 ? da : termine(await liste(w, 'PROPFIND', pfad, propfind('<D:getetag/>'), '1'));
}

type Datei = { id: string; etag: string; ics: string };

/** Die Dateien selbst. `offen`: gibt es, ließen sich aber nicht holen — die App
 *  fragt danach wieder, statt sie für erledigt zu halten. */
export async function holen(w: Weg, pfade: string[]): Promise<{ da: Datei[]; offen: string[] }> {
  if (pfade.length === 0) return { da: [], offen: [] };
  const ordner = pfade[0].slice(0, pfade[0].lastIndexOf('/') + 1);
  const gefragt = new Map(pfade.map((p) => [schluessel(p), p]));
  const da: Datei[] = [];
  try {
    const antwort = await liste(
      w,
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
      const r = await frage(w, 'GET', new URL(p, w.heim).href);
      // Auch Unlesbares geht mit: die App zählt es und fragt nicht jede Minute danach.
      if (r.status === 200 && r.text.trim()) da.push({ id: p, etag: r.etag, ics: r.text });
      else if (r.status !== 404 && r.status !== 410) offen.push(p);
    }
  }));
  if (offen.length > 0) console.warn(w.wer, 'holen', `${offen.length} von ${pfade.length} offen`);
  return { da, offen };
}

/** `etag` null = neu; nie wird etwas überschrieben, das die App nicht kennt. */
async function schreiben(w: Weg, pfad: string, ics: string, etag: string | null) {
  // Google versteht `If-None-Match` nicht: dort sehen wir vorher selbst nach.
  if (!etag && w.schautSelbst && (await frage(w, 'GET', new URL(pfad, w.heim).href)).status === 200) throw new Fehler('konflikt', 'gibt es schon');
  const r = await frage(w, 'PUT', new URL(pfad, w.heim).href, ics, {
    'Content-Type': 'text/calendar; charset=utf-8',
    ...(etag ? { 'If-Match': etag } : w.schautSelbst ? {} : { 'If-None-Match': '*' }),
  });
  if ([404, 409, 410, 412].includes(r.status)) throw new Fehler('konflikt', `PUT ${r.status}`);
  if (r.status >= 300) throw new Fehler('abgelehnt', `PUT ${r.status}`);
  // Der Server schreibt manches um: gelten soll, was wirklich dort liegt.
  return { da: (await holen(w, [pfad])).da[0] ?? null };
}

async function loeschen(w: Weg, pfad: string, etag: string | null) {
  const r = await frage(w, 'DELETE', new URL(pfad, w.heim).href, undefined, etag ? { 'If-Match': etag } : {});
  if (r.status === 412) throw new Fehler('konflikt');
  if (r.status >= 300 && r.status !== 404 && r.status !== 410) throw new Fehler('abgelehnt', `DELETE ${r.status}`);
}

export type Bitte = Record<string, unknown> | undefined;

/** Was bei jedem Anbieter gleich geht: nachsehen, holen, schreiben, löschen. */
export async function mitTerminen(w: Weg, d: Bitte): Promise<object> {
  const heimPfad = new URL(w.heim).pathname;
  /** Nur Pfade im eigenen Kalenderordner — der Rechner steht ohnehin fest. */
  const pfad = (roh: unknown): string => {
    const p = typeof roh === 'string' && roh.length <= 2000 ? new URL(roh, w.heim) : null;
    if (!p || p.origin !== new URL(w.heim).origin || !p.pathname.startsWith(heimPfad) || p.search || p.hash) throw new Unzulaessig('kein Pfad im eigenen Kalender');
    return p.pathname;
  };
  /** Der Pfad eines ganzen Kalenders endet mit „/": der wird hier nie angefasst. */
  const termin = (roh: unknown): string => {
    const p = pfad(roh);
    if (p.endsWith('/')) throw new Unzulaessig('kein Termin');
    return p;
  };
  const etag = typeof d?.etag === 'string' && d.etag ? d.etag.replace(/[\r\n]/g, '') : null;
  switch (d?.was) {
    case 'inhalt':
      return { da: await inhalt(w, pfad(d.kalender)) };
    case 'holen':
      if (!Array.isArray(d.pfade) || d.pfade.length > 100) throw new Unzulaessig('höchstens 100 Pfade');
      return holen(w, d.pfade.map(termin));
    case 'schreiben':
      if (typeof d.ics !== 'string' || d.ics.length > MAX_ICS) throw new Unzulaessig('kein Termin');
      return schreiben(w, termin(d.pfad), d.ics, etag);
    case 'loeschen':
      await loeschen(w, termin(d.pfad), etag);
      return {};
    default:
      throw new Unzulaessig('unbekannt');
  }
}

