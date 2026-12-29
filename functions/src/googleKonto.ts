// googleKonto.ts — Google-Kalender zum Lesen und Ändern, mit einer Anmeldung bei
// Google.
//
// Google lässt andere Programme nur über OAuth hinein, und dafür braucht es einen
// „Client“: den legt der Nutzer einmal in der Google-Cloud-Konsole an („Personal
// mode“, nur für sein eigenes Konto) und trägt Kennung und Schlüssel in Stoa ein.
// Danach meldet er sich bei Google an und kommt über `googleZurueck` hierher
// zurück. Die Termine selbst laufen über CalDAV wie bei Apple (dav.ts); nur die
// Liste der Kalender gibt es dort nicht vollständig, die kommt aus der Kalender-API.
//
// Alles liegt in `google/{uid}` neben den Kalenderadressen (google.ts), für die App
// gesperrt: Schlüssel und Marken gehen nie wieder hinaus, außer an Google.
import type { Request, Response } from 'express';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { type Bitte, Fehler, erstes, frage, liste, mitTerminen, propfind, type Weg } from './dav.js';

// Auch wenn eine Prüfung dieses Modul selbst lädt: nie eine Anfrage an das echte Google.
const PROBE = process.env.FUNCTIONS_EMULATOR === 'true' || process.env.FIRESTORE_EMULATOR_HOST !== undefined;
const NACHBAU = 'http://127.0.0.1:8099';
const ORT = {
  anmelden: PROBE ? `${NACHBAU}/o/oauth2/v2/auth` : 'https://accounts.google.com/o/oauth2/v2/auth',
  marke: PROBE ? `${NACHBAU}/token` : 'https://oauth2.googleapis.com/token',
  widerruf: PROBE ? `${NACHBAU}/revoke` : 'https://oauth2.googleapis.com/revoke',
  api: PROBE ? NACHBAU : 'https://www.googleapis.com',
  dav: PROBE ? NACHBAU : 'https://apidata.googleusercontent.com',
};
const BEREICH = 'https://www.googleapis.com/auth/calendar';
const FRIST_MS = 20_000;
const ANMELDEN_MS = 20 * 60_000;

type Zugang = { id: string; geheim: string };
type Konto = { mail: string; dauer: string };
type Anmeldung = { nonce: string; beweis: string; bis: number; ziel: string; eigenes: boolean; zugang: Zugang };
type Ablage = { zugang?: Zugang; konto?: Konto; anmeldung?: Anmeldung };

const ref = (uid: string) => getFirestore().doc(`google/${uid}`);
const lies = async (uid: string) => ((await ref(uid).get()).data() ?? {}) as Ablage;
const hash = (s: string) => createHash('sha256').update(s).digest('base64url');

/** Hierhin schickt Google zurück; genau so muss es beim Client eingetragen sein. */
const rueckweg = () => {
  const projekt = process.env.GCLOUD_PROJECT;
  return PROBE ? `http://127.0.0.1:5001/${projekt}/europe-west3/googleZurueck` : `https://europe-west3-${projekt}.cloudfunctions.net/googleZurueck`;
};

// ─── Marken ─────────────────────────────────────────────────────────────────

type Marken = { access_token?: string; expires_in?: number; refresh_token?: string; scope?: string; error?: string };

async function marken(z: Zugang, was: Record<string, string>): Promise<Marken> {
  let r: globalThis.Response;
  try {
    r = await fetch(ORT.marke, { method: 'POST', signal: AbortSignal.timeout(FRIST_MS), body: new URLSearchParams({ client_id: z.id, client_secret: z.geheim, ...was }) });
  } catch (e) {
    throw new Fehler('netz', String((e as Error).message));
  }
  if (r.status === 429 || r.status >= 500) throw new Fehler('netz', `Google antwortet ${r.status}`);
  return (await r.json().catch(() => ({ error: `Status ${r.status}` }))) as Marken;
}

/** Gelten eine Stunde; aufgehoben nur im Gedächtnis dieser Function. */
const gemerkt = new Map<string, { marke: string; bis: number; dauer: string }>();

async function ausweis(uid: string, z: Zugang, k: Konto): Promise<string> {
  const da = gemerkt.get(uid);
  if (da && da.dauer === k.dauer && da.bis > Date.now()) return da.marke;
  const m = await marken(z, { grant_type: 'refresh_token', refresh_token: k.dauer });
  // Bei Google entzogen, oder der Client ist gelöscht: nur neu anmelden hilft.
  if (!m.access_token) throw new Fehler('kennwort', m.error ?? 'keine Marke');
  gemerkt.set(uid, { marke: m.access_token, bis: Date.now() + ((m.expires_in ?? 3600) - 120) * 1000, dauer: k.dauer });
  return m.access_token;
}

const weg = (marke: string): Weg => ({
  wer: 'Google',
  ausweis: `Bearer ${marke}`,
  heim: `${ORT.dav}/caldav/v2/`,
  erlaubt: (url) => (PROBE ? url.origin === NACHBAU : url.protocol === 'https:' && url.port === '' && ['apidata.googleusercontent.com', 'www.googleapis.com'].includes(url.hostname)),
  schautSelbst: true,
});

// ─── Kalender ───────────────────────────────────────────────────────────────

type Eintrag = { id: string; summary?: string; summaryOverride?: string; backgroundColor?: string; accessRole?: string; primary?: boolean; selected?: boolean };

const pfadVon = (id: string) => `/caldav/v2/${encodeURIComponent(id)}/events/`;

async function kalenderliste(w: Weg): Promise<Eintrag[]> {
  const aus: Eintrag[] = [];
  let seite = '';
  do {
    const r = await frage(w, 'GET', `${ORT.api}/calendar/v3/users/me/calendarList?maxResults=250&minAccessRole=reader${seite && `&pageToken=${encodeURIComponent(seite)}`}`);
    if (r.status !== 200) throw new Fehler('netz', `Kalenderliste ${r.status}`);
    const j = JSON.parse(r.text) as { items?: Eintrag[]; nextPageToken?: string };
    aus.push(...(j.items ?? []));
    seite = j.nextPageToken ?? '';
  } while (seite && aus.length < 1000);
  // Der eigene zuerst: in ihn kommt Neues, solange niemand etwas anderes wählt.
  return aus.sort((a, b) => Number(b.primary === true) - Number(a.primary === true));
}

/** Ändert sich mit jedem Termin darin. null = unbekannt, dann sieht die App nach. */
async function stand(w: Weg, pfad: string): Promise<string | null> {
  const [da] = await liste(w, 'PROPFIND', pfad, propfind('<S:getctag/><D:sync-token/>'), '0');
  return (da && (erstes(da.prop, 'getctag')?.text || erstes(da.prop, 'sync-token')?.text || '').trim()) || null;
}

async function kalender(w: Weg) {
  const da = (await kalenderliste(w)).map((k) => ({
    id: pfadVon(k.id),
    name: (k.summaryOverride || k.summary || k.id).slice(0, 200),
    farbe: /^#[0-9a-f]{6}$/i.test(k.backgroundColor ?? '') ? (k.backgroundColor as string) : null,
    schreibbar: k.accessRole === 'owner' || k.accessRole === 'writer',
    marke: null as string | null,
    // Bei Google ausgeblendet, oder Österreichs Feiertage — die zeigt Stoa selbst.
    leise: k.selected !== true || /\baustrian(\.official)?#holiday@/.test(k.id),
  }));
  const rest = [...da];
  await Promise.all(Array.from({ length: Math.min(6, rest.length) }, async () => {
    for (let k = rest.shift(); k; k = rest.shift()) {
      try {
        k.marke = await stand(w, k.id);
      } catch (e) {
        // Dieser eine gibt nichts her; beim Holen sagt die App, warum.
        if (!(e instanceof Fehler) || e.art === 'netz' || e.art === 'kennwort') throw e;
      }
    }
  }));
  return da;
}

// ─── Anmelden ───────────────────────────────────────────────────────────────

async function anmelden(uid: string, d: Record<string, unknown>, ziel: string): Promise<object> {
  const id = String(d.id ?? '').trim();
  const geheim = String(d.geheim ?? '').trim();
  const da = await lies(uid);
  let { zugang } = da;
  if (id || geheim) {
    if (!/^[\w-]{5,150}\.apps\.googleusercontent\.com$/.test(id)) return { fehler: 'id' };
    if (!/^[\w-]{10,150}$/.test(geheim)) return { fehler: 'geheim' };
    zugang = { id, geheim };
  }
  if (!zugang) return { fehler: 'id' };
  const nonce = randomBytes(24).toString('base64url');
  const beweis = randomBytes(48).toString('base64url');
  // Vorher schon merken, solange nichts verbunden ist: Google zeigt den Schlüssel
  // nur einmal, und scheitert der erste Versuch, tippte man alles von vorn.
  await ref(uid).set({ ...(da.konto ? {} : { zugang }), anmeldung: { nonce: hash(nonce), beweis, bis: Date.now() + ANMELDEN_MS, ziel, eigenes: d.eigenes === true || !ziel, zugang } satisfies Anmeldung }, { merge: true });
  return {
    url: `${ORT.anmelden}?${new URLSearchParams({
      client_id: zugang.id,
      redirect_uri: rueckweg(),
      response_type: 'code',
      scope: BEREICH,
      // Beides zusammen gibt die dauerhafte Marke; ohne `consent` nur beim ersten Mal.
      access_type: 'offline',
      prompt: 'consent',
      state: `${uid}.${nonce}`,
      code_challenge: hash(beweis),
      code_challenge_method: 'S256',
    })}`,
  };
}

const maskiert = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const seite = (titel: string, text: string, link?: { ziel: string; name: string }) => `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Stoa</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;font:17px/1.5 system-ui,sans-serif;background:#fff;color:#0f4552}
main{max-width:24rem;padding:2rem}h1{font:400 1.6rem/1.25 Georgia,serif;margin:0 0 .75rem}p{margin:0 0 1.25rem}a{color:inherit;font-weight:500}
@media(prefers-color-scheme:dark){body{background:#0e1d22;color:#d7e8ec}}</style></head><body><main><h1>${maskiert(titel)}</h1><p>${maskiert(text)}</p>${link ? `<a href="${maskiert(link.ziel)}">${maskiert(link.name)}</a>` : ''}</main></body></html>`;

/** Hier kommt der Nutzer von Google zurück. Öffentlich erreichbar: wer er ist, sagt
 *  nur `state`, und der gilt einmal, für kurze Zeit und für diese eine Anmeldung. */
export async function googleZurueck(req: Request, res: Response): Promise<void> {
  const zeige = (status: number, ...a: Parameters<typeof seite>) => void res.status(status).send(seite(...a));
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" });
  const wort = (name: string) => (typeof req.query[name] === 'string' ? (req.query[name] as string) : '');
  const [uid = '', nonce = ''] = wort('state').split('.');
  const veraltet = () => zeige(400, 'Das hat zu lange gedauert', 'Diese Anmeldung gilt nicht mehr. Geh zurück zu Stoa und beginne sie dort noch einmal.');
  if (req.method !== 'GET' || !/^[\w-]{1,128}$/.test(uid) || !nonce) return veraltet();

  const a = await getFirestore().runTransaction(async (t) => {
    const da = ((await t.get(ref(uid))).data() as Ablage | undefined)?.anmeldung;
    if (!da || !timingSafeEqual(Buffer.from(da.nonce), Buffer.from(hash(nonce)))) return null;
    t.update(ref(uid), { anmeldung: FieldValue.delete() });
    return da.bis > Date.now() ? da : null;
  });
  if (!a) return veraltet();
  const zurueck = { ziel: `${a.ziel}/einstellungen`, name: 'Zurück zu Stoa' };
  // Als App am Home-Bildschirm hat Stoa einen eigenen Speicher; ein Link öffnete
  // hier eine zweite, abgemeldete.
  const schief = (titel: string, text: string) => zeige(400, titel, a.eigenes ? `${text} Schließ dieses Fenster, dann bist du wieder in Stoa.` : text, a.eigenes ? undefined : zurueck);
  if (!wort('code')) return schief('Nicht verbunden', wort('error') === 'access_denied' ? 'Du hast bei Google abgebrochen.' : `Google meldet: ${wort('error').slice(0, 80) || 'keine Antwort'}.`);

  try {
    const m = await marken(a.zugang, { grant_type: 'authorization_code', code: wort('code'), redirect_uri: rueckweg(), code_verifier: a.beweis });
    if (m.error === 'invalid_client') return schief('Der Clientschlüssel stimmt nicht', 'Kopiere ihn bei Google noch einmal und trage ihn in Stoa neu ein.');
    if (!m.access_token || !m.refresh_token) return schief('Nicht verbunden', `Google meldet: ${(m.error ?? 'keine dauerhafte Anmeldung').slice(0, 80)}. Beginne in Stoa noch einmal.`);
    if (!(m.scope ?? '').split(' ').includes(BEREICH)) return schief('Der Kalender fehlt noch', 'Du hast Stoa bei Google den Kalender nicht erlaubt. Melde dich noch einmal an und lass das Häkchen dort gesetzt.');
    // Erst nachsehen, dann merken: beide Schnittstellen müssen eingeschaltet sein.
    const w = weg(m.access_token);
    let mail = '';
    try {
      mail = (await kalenderliste(w)).find((k) => k.primary)?.id ?? '';
      if (!mail) throw new Fehler('netz', 'kein eigener Kalender');
      await stand(w, pfadVon(mail));
    } catch (e) {
      if (!(e instanceof Fehler)) throw e;
      console.warn('google', 'erste Probe', e.message);
      return schief('Google lässt Stoa noch nicht an den Kalender', 'Meist sind die beiden Schnittstellen noch nicht eingeschaltet („Google Calendar API“ und „CalDAV API“, Schritt 3 in Stoa). Nach dem Einschalten dauert es ein paar Minuten. Melde dich dann in Stoa noch einmal an.');
    }
    gemerkt.delete(uid);
    await ref(uid).set({ zugang: a.zugang, konto: { mail: mail.toLowerCase(), dauer: m.refresh_token } satisfies Konto }, { merge: true });
  } catch (e) {
    console.error('google', 'Anmeldung', (e as Error).message);
    return schief('Google antwortet gerade nicht', 'Versuch es in ein paar Minuten noch einmal.');
  }
  if (a.eigenes) return zeige(200, 'Verbunden', 'Schließ dieses Fenster, dann bist du wieder in Stoa. Deine Termine kommen gleich.');
  res.redirect(302, zurueck.ziel);
}

// ─── Was die App rufen kann ─────────────────────────────────────────────────

/** Zieht bei Google zurück, was wir dort dürfen. Gelingt es nicht, ist die Marke
 *  hier trotzdem weg. */
const widerrufen = (k: Konto | undefined) =>
  k ? fetch(ORT.widerruf, { method: 'POST', signal: AbortSignal.timeout(FRIST_MS), body: new URLSearchParams({ token: k.dauer }) }).then((r) => r.body?.cancel()).catch(() => {}) : undefined;

export const googleKontoVergessen = async (uid: string): Promise<void> => {
  gemerkt.delete(uid);
  await widerrufen((await lies(uid)).konto);
};

async function tun(uid: string, d: Bitte, ziel: string): Promise<object> {
  if (d?.was === 'anmelden') return anmelden(uid, d, ziel);
  if (d?.was === 'trennen') {
    await googleKontoVergessen(uid);
    await getFirestore().runTransaction(async (t) => {
      const kalender = (await t.get(ref(uid))).data()?.kalender as unknown[] | undefined;
      if (kalender?.length) t.set(ref(uid), { kalender });
      else t.delete(ref(uid));
    });
    return {};
  }
  const { zugang, konto } = await lies(uid);
  if (d?.was === 'stand') return { rueckweg: rueckweg(), bereit: zugang !== undefined };
  if (!zugang || !konto) throw new Fehler('getrennt');
  const los = async () => {
    const w = weg(await ausweis(uid, zugang, konto));
    return d?.was === 'kalender' ? { benutzer: konto.mail, kalender: await kalender(w) } : mitTerminen(w, d);
  };
  try {
    return await los();
  } catch (e) {
    // Eine Marke kann vor ihrer Zeit enden: einmal mit einer frischen.
    if (!(e instanceof Fehler) || e.art !== 'kennwort' || !gemerkt.delete(uid)) throw e;
    return los();
  }
}

export async function googleKonto(uid: string, d: Bitte, ziel: string): Promise<object> {
  try {
    return await tun(uid, d, ziel);
  } catch (e) {
    if (!(e instanceof Fehler)) throw e;
    if (e.art !== 'getrennt' && e.art !== 'konflikt') console.warn('google', d?.was, e.message);
    return { fehler: e.art, ...(e.message ? { grund: e.message } : {}) };
  }
}
