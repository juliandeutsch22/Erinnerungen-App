// firebase-einstellen.mjs — bringt das Firebase-Projekt in den Zustand, den Stoa
// braucht, und schreibt die Angaben für den Bau nach .env.local.
//
// Läuft bei jeder Auslieferung: was fehlt, entsteht; was schon stimmt, bleibt.
// Das Wichtigste daran: Registrieren ist aus — gesetzt UND von außen nachgeprüft.
// Ist es danach noch offen, bricht der Ablauf ab, bevor etwas live geht.
//
// Braucht GOOGLE_APPLICATION_CREDENTIALS (Datei des Dienstkontos), STOA_ADRESSE.
import { Buffer } from 'node:buffer';
import { createSign, randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

const REGION = 'europe-west3';
const ende = (text) => {
  console.error(`::error::${text}`);
  process.exit(1);
};
let konto;
try {
  konto = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
} catch {
  /* unten */
}
if (!konto?.private_key || !konto.project_id) ende('FIREBASE_SERVICE_ACCOUNT ist nicht die JSON-Datei des Dienstkontos.');
const projekt = konto.project_id;
const seite = new URL(process.env.STOA_ADRESSE);

// ─── Ist es überhaupt das Projekt von Stoa? ─────────────────────────────────
// Vor jeder Änderung und ohne Zugang geprüft. Der Ablauf überschreibt Seite,
// Regeln und Anmeldung des Projekts, zu dem der Schlüssel gehört — mit dem
// Schlüssel eines fremden Projekts hat er am 28.12.2026 Senklot ersetzt.
const erlaubt = process.env.STOA_PROJEKT?.trim();
if (erlaubt ? projekt !== erlaubt : !/^stoa-/.test(projekt))
  ende(`Der Schlüssel gehört zum Projekt „${projekt}", das ist nicht das von Stoa. Es wurde nichts verändert. Heißt das eigene Projekt wirklich so, gehört der Name in die Variable STOA_PROJEKT (siehe docs/WEB-AUSLIEFERUNG.md).`);
{
  const r = await fetch(`https://${projekt}.web.app/`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r || (!r.ok && r.status !== 404)) ende(`Es ließ sich nicht feststellen, was unter ${projekt}.web.app läuft. Es wurde nichts verändert.`);
  if (r.ok && !/<title>Stoa\b/.test(await r.text())) ende(`Unter ${projekt}.web.app läuft schon eine andere App. Es wurde nichts verändert.`);
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── Anmelden als Dienstkonto ───────────────────────────────────────────────
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jetzt = Math.floor(Date.now() / 1000);
const roh = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: konto.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform https://www.googleapis.com/auth/firebase', aud: 'https://oauth2.googleapis.com/token', iat: jetzt, exp: jetzt + 3600 })}`;
const ausweis = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${roh}.${createSign('RSA-SHA256').update(roh).sign(konto.private_key, 'base64url')}` }),
});
if (!ausweis.ok) ende(`Das Dienstkonto wird nicht angenommen (Antwort ${ausweis.status}) — ist der Schlüssel noch gültig?`);
const { access_token: marke } = await ausweis.json();

/** `null` bei „gibt es nicht"; jeder andere Fehler bricht ab, außer `weich`. */
async function api(methode, url, inhalt, weich = false) {
  const r = await fetch(url, {
    method: methode,
    headers: { Authorization: `Bearer ${marke}`, 'Content-Type': 'application/json', 'x-goog-user-project': projekt },
    body: inhalt && JSON.stringify(inhalt),
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (methode === 'GET' && r.status === 404) return null;
  const text = `${methode} ${new URL(url).pathname}: ${r.status} ${j.error?.message ?? ''}`;
  if (!weich) ende(text);
  console.log(`::warning::${text}`);
  return null;
}
async function fertig(basis, vorgang) {
  for (let i = 0; vorgang && !vorgang.done && i < 60; i += 1) {
    await warte(3000);
    vorgang = await api('GET', `${basis}/${vorgang.name}`);
  }
  if (vorgang?.error) ende(vorgang.error.message);
  return vorgang?.response;
}

// ─── Datenbank ──────────────────────────────────────────────────────────────
const fsApi = 'https://firestore.googleapis.com/v1';
const db = `${fsApi}/projects/${projekt}/databases/(default)`;
if (!(await api('GET', db))) {
  console.log(`Datenbank anlegen (${REGION}) …`);
  await fertig(fsApi, await api('POST', `${fsApi}/projects/${projekt}/databases?databaseId=(default)`, { type: 'FIRESTORE_NATIVE', locationId: REGION, deleteProtectionState: 'DELETE_PROTECTION_ENABLED' }));
}
// Täglich, sieben Tage zurück. Klappt es nicht, soll das die App nicht aufhalten.
const plaene = await api('GET', `${db}/backupSchedules`, undefined, true);
if (plaene && !plaene.backupSchedules?.length) await api('POST', `${db}/backupSchedules`, { retention: '604800s', dailyRecurrence: {} }, true);

// ─── Speicher für Fotos, Dokumente, Sicherungen ─────────────────────────────
const stApi = `https://firebasestorage.googleapis.com/v1alpha/projects/${projekt}/defaultBucket`;
let eimer = await api('GET', stApi);
if (!eimer?.bucket) {
  console.log(`Speicher anlegen (${REGION}) …`);
  eimer = await api('POST', stApi, { location: REGION });
}
const bucket = eimer.bucket.name.split('/').at(-1);
// Ohne das darf der Browser Dateien zwar ablegen, aber nicht wieder lesen.
await api('PATCH', `https://storage.googleapis.com/storage/v1/b/${bucket}?fields=cors`, {
  cors: [{ origin: [seite.origin, `https://${projekt}.web.app`, `https://${projekt}.firebaseapp.com`], method: ['GET'], responseHeader: ['Content-Type', 'Authorization'], maxAgeSeconds: 3600 }],
});

// ─── Web-App (liefert den öffentlichen Schlüssel) ───────────────────────────
const fbApi = 'https://firebase.googleapis.com/v1beta1';
let app = (await api('GET', `${fbApi}/projects/${projekt}/webApps`))?.apps?.[0];
if (!app) app = await fertig(fbApi, await api('POST', `${fbApi}/projects/${projekt}/webApps`, { displayName: 'Stoa' }));
const { apiKey } = await api('GET', `${fbApi}/projects/${projekt}/webApps/${app.appId}/config`);

// ─── Anmeldung ──────────────────────────────────────────────────────────────
const idApi = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projekt}/config`;
let anmeldung = await api('GET', idApi);
if (!anmeldung) {
  await api('POST', `https://identitytoolkit.googleapis.com/v2/projects/${projekt}/identityPlatform:initializeAuth`, {});
  for (let i = 0; !anmeldung && i < 20; i += 1) {
    await warte(3000);
    anmeldung = await api('GET', idApi);
  }
  if (!anmeldung) ende('Die Anmeldung ließ sich nicht einrichten.');
}
const aendern = (felder, inhalt, weich) => api('PATCH', `${idApi}?updateMask=${felder}`, inhalt, weich);
await aendern('signIn.email,client.permissions,authorizedDomains', {
  signIn: { email: { enabled: true, passwordRequired: true } },
  client: { permissions: { disabledUserSignup: true, disabledUserDeletion: true } },
  authorizedDomains: [...new Set([...(anmeldung.authorizedDomains ?? []), `${projekt}.firebaseapp.com`, `${projekt}.web.app`, seite.hostname])],
});
// Verrät niemandem, ob es ein Konto gibt; mindestens acht Zeichen.
await aendern('emailPrivacyConfig,passwordPolicyConfig', {
  emailPrivacyConfig: { enableImprovedEmailPrivacy: true },
  passwordPolicyConfig: { passwordPolicyEnforcementState: 'ENFORCE', passwordPolicyVersions: [{ customStrengthOptions: { minPasswordLength: 8 } }] },
}, true);

/** Versucht wirklich, sich zu registrieren — wie es ein Fremder täte. */
async function registrieren() {
  const ruf = (weg, inhalt) =>
    fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${weg}?key=${apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(inhalt) }).then((r) => r.json());
  const a = await ruf('signUp', { email: `probe-${randomUUID()}@example.com`, password: randomUUID(), returnSecureToken: true });
  if (a.localId) await api('POST', `https://identitytoolkit.googleapis.com/v1/projects/${projekt}/accounts:delete`, { localId: a.localId }, true);
  return a.localId ? 'offen' : a.error?.message ?? 'unklar';
}
let antwort = '';
for (let i = 0; i < 10; i += 1) {
  antwort = await registrieren();
  if (antwort.startsWith('ADMIN_ONLY_OPERATION')) break;
  await warte(3000);
}
if (!antwort.startsWith('ADMIN_ONLY_OPERATION')) ende(`Registrieren ist nicht nachweislich abgeschaltet (${antwort}). Es wird nichts ausgeliefert.`);

writeFileSync(
  new URL('../.env.local', import.meta.url),
  `EXPO_PUBLIC_FIREBASE_API_KEY=${apiKey}\nEXPO_PUBLIC_FIREBASE_PROJECT_ID=${projekt}\nEXPO_PUBLIC_FIREBASE_BUCKET=${bucket}\n`,
);
if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `PROJEKT=${projekt}\n`);
console.log(`Projekt ${projekt} ist bereit. Registrieren ist aus.`);
