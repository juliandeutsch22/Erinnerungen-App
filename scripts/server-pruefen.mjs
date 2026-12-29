// server-pruefen.mjs — die Serverseite gegen den örtlichen Firebase-Emulator:
//
//   npm run pruefen:server
//
// Fünf Fragen: Kommt jemand an fremde Daten? Führt `aendern` richtig zusammen?
// Kommt eine fällige Mitteilung verschlüsselt beim Gerät an? Findet `icloud` den
// iPhone-Kalender, ohne etwas zu überschreiben oder das Passwort zu zeigen? Geht
// mit einem gelöschten Konto alles mit?
import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, signInWithEmailAndPassword } from 'firebase/auth';
import * as fs from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import * as st from 'firebase/storage';

import { nachbau } from './caldav-nachbau.mjs';

const projectId = process.env.GCLOUD_PROJECT;
assert.ok(projectId?.startsWith('demo-') && process.env.FIRESTORE_EMULATOR_HOST, 'nur gegen den Emulator: npm run pruefen:server');
const bucket = `${projectId}.firebasestorage.app`;

// Derselbe firebase-admin wie in den Functions, sonst gäbe es zwei davon.
const hol = createRequire(new URL('../functions/package.json', import.meta.url));
const admin = hol('firebase-admin/app');
admin.initializeApp({ projectId, storageBucket: bucket });
const nutzer = hol('firebase-admin/auth').getAuth();
const D = hol('firebase-admin/firestore').getFirestore();
const eimerD = hol('firebase-admin/storage').getStorage().bucket();
const { verschicken } = await import('../functions/lib/mitteilungen.js');
const { aufraeumen } = await import('../functions/lib/aufraeumen.js');
const { ABLAGEN } = await import('../functions/lib/bestand.js');

let rot = 0;
const pruefe = async (name, tun) => {
  try {
    await tun();
    console.log('ok  ', name);
  } catch (e) {
    rot += 1;
    console.log('ROT ', name, '\n     ', String(e.message + (e.cause ? ` — ${e.cause.message}` : '')).split('\n').slice(0, 6).join('\n      '));
  }
};
async function warte(bed) {
  for (let i = 0; i < 40 && !(await bed()); i += 1) await new Promise((r) => setTimeout(r, 200));
}
const code = (tun) => tun().then(() => 'erlaubt', (e) => e.code);

function neu(name) {
  const app = initializeApp({ apiKey: 'demo', projectId, storageBucket: bucket }, `${name}${Math.random()}`);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = fs.getFirestore(app);
  fs.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const speicher = st.getStorage(app);
  st.connectStorageEmulator(speicher, '127.0.0.1', 9199);
  speicher.maxUploadRetryTime = speicher.maxOperationRetryTime = 2000;
  const fn = getFunctions(app, 'europe-west3');
  connectFunctionsEmulator(fn, '127.0.0.1', 5001);
  return { app, auth, db, datei: (p) => st.ref(speicher, p), rufe: async (n, d = {}) => (await httpsCallable(fn, n)(d)).data };
}
async function konto(name) {
  const email = `${name}-${Date.now()}@example.com`;
  const { uid } = await nutzer.createUser({ email, password: 'passwort-lang' });
  const c = neu(name);
  await signInWithEmailAndPassword(c.auth, email, 'passwort-lang');
  return Object.assign(c, { ich: uid });
}
const [anna, bert] = await Promise.all([konto('anna'), konto('bert')]);
const fremd = neu('fremd');
const zeilen = (c, wen = c.ich) => fs.collection(c.db, 'konten', wen, 'zeilen');
const lies = async (c, ab = 0) =>
  (await fs.getDocsFromServer(fs.query(zeilen(c), fs.where('stand', '>', ab), fs.orderBy('stand')))).docs.map((s) => {
    const d = s.data();
    return { ...d, daten: JSON.parse(d.gz ? gunzipSync(d.gz.toUint8Array()).toString() : d.daten) };
  });
const sende = (c, ...p) => c.rufe('aendern', { aenderungen: p });

await pruefe('App und Server kennen dieselben Ablagen', () => {
  const quelle = readFileSync(new URL('../src/data/web/idb.ts', import.meta.url), 'utf8');
  const app = /ABLAGEN = \[([^\]]+)\]/.exec(quelle)[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1));
  assert.deepEqual(app, ABLAGEN);
});
await pruefe('ohne Anmeldung: nichts lesen, nichts schreiben', async () => {
  assert.equal(await code(() => fs.getDocsFromServer(zeilen(fremd, anna.ich))), 'permission-denied');
  assert.equal(await code(() => fs.getDocFromServer(fs.doc(fremd.db, 'konten', anna.ich))), 'permission-denied');
  for (const f of ['aendern', 'plan', 'push', 'icloud', 'google', 'googleKonto']) assert.equal(await code(() => fremd.rufe(f)), 'functions/unauthenticated', f);
});
await pruefe('angemeldet: nur über aendern schreiben, Internes bleibt zu', async () => {
  assert.equal(await code(() => fs.setDoc(fs.doc(zeilen(anna), 'x'), { stand: 1 })), 'permission-denied');
  assert.equal(await code(() => fs.setDoc(fs.doc(anna.db, 'konten', anna.ich), { stand: 99 })), 'permission-denied');
  assert.equal(await code(() => fs.getDocsFromServer(fs.collection(anna.db, 'konten'))), 'permission-denied');
  assert.equal(await code(() => fs.getDocsFromServer(fs.collectionGroup(anna.db, 'zeilen'))), 'permission-denied');
  for (const p of [`plaene/${anna.ich}`, `icloud/${anna.ich}`, `google/${anna.ich}`, 'intern/versand', 'geraete/x']) assert.equal(await code(() => fs.getDocFromServer(fs.doc(anna.db, p))), 'permission-denied', p);
});
await pruefe('zwei Konten, dieselbe Kennung: jeder sieht nur seins', async () => {
  await sende(anna, { ablage: 'notes', id: 'n', neu: true, felder: { body: 'Annas Notiz', tags: ['a', ['b']] } });
  await sende(bert, { ablage: 'notes', id: 'n', neu: true, felder: { body: 'Berts Notiz' } });
  assert.deepEqual((await lies(anna)).map((z) => z.daten.body), ['Annas Notiz']);
  assert.deepEqual((await lies(bert)).map((z) => z.daten.body), ['Berts Notiz']);
  assert.equal(await code(() => fs.getDocsFromServer(zeilen(bert, anna.ich))), 'permission-denied');
});
await pruefe('feldweise zusammenführen, Feld entfernen, löschen, zurückholen', async () => {
  const ab = await sende(anna, { ablage: 'notes', id: 'n', felder: { pinned: true }, weg: ['tags'] });
  assert.deepEqual((await lies(anna)).at(-1).daten, { body: 'Annas Notiz', pinned: true });
  await sende(anna, { ablage: 'notes', id: 'n', geloescht: true });
  await sende(anna, { ablage: 'notes', id: 'n', felder: { body: 'spät' } });
  const [z] = await lies(anna, ab);
  assert.deepEqual([z.geloescht, z.daten], [true, {}]);
  // Zweimal derselbe Eintrag in einem Paket: der Reihe nach.
  await sende(anna, { ablage: 'notes', id: 'n', neu: true, felder: { body: 'wieder da' } }, { ablage: 'notes', id: 'n', felder: { pinned: false } });
  assert.deepEqual((await lies(anna, ab)).map((x) => [x.geloescht, x.daten]), [[false, { body: 'wieder da', pinned: false }]]);
});
await pruefe('Ordner reisen mit, auch intelligente', async () => {
  const vorher = (await lies(anna)).at(-1).stand;
  const smart = { alle: true, tags: ['garten'], listId: null };
  await sende(anna, { ablage: 'folders', id: 'o', neu: true, felder: { name: 'Garten', parentId: null, smart } }, { ablage: 'notes', id: 'n', felder: { folderId: 'o' } });
  const z = await lies(anna, vorher);
  assert.deepEqual(z.map((x) => x.ablage), ['folders', 'notes']);
  assert.deepEqual([z[0].daten.smart, z[1].daten.folderId], [smart, 'o']);
});
await pruefe('Haushaltsbuch reist mit, auch gestrichene Male', async () => {
  const vorher = (await lies(anna)).at(-1).stand;
  const felder = { titel: 'Miete', betrag: 80000, rrule: 'monthly', ausnahmen: { '2027-02-01': null, '2027-03-01': 70000 } };
  await sende(anna, { ablage: 'buchungen', id: 'b', neu: true, felder });
  assert.deepEqual((await lies(anna, vorher)).map((z) => [z.ablage, z.daten]), [['buchungen', felder]]);
});
await pruefe('gleichzeitiges Schreiben: kein Stand doppelt, keiner fehlt', async () => {
  const vorher = (await lies(anna)).at(-1).stand;
  await Promise.all(Array.from({ length: 12 }, (_, i) => sende(anna, { ablage: 'tasks', id: `t${i}`, neu: true, felder: { i } }, { ablage: 'tasks', id: `u${i}`, neu: true, felder: { i } })));
  const s = (await lies(anna, vorher)).map((z) => z.stand);
  assert.deepEqual(s, Array.from({ length: 24 }, (_, i) => vorher + 1 + i));
});
await pruefe('Unzulässiges wird als Inhalt abgelehnt, das Paket ganz verworfen', async () => {
  const gut = { ablage: 'tasks', id: 'halb', neu: true, felder: {} };
  for (const faul of [{ ablage: 'quatsch', id: 'x' }, { ablage: 'tasks', id: '' }, { ablage: 'tasks', id: 'x', felder: [] }, null]) {
    assert.equal(await code(() => sende(anna, gut, faul)), 'functions/invalid-argument');
  }
  assert.ok(!(await lies(anna)).some((z) => z.id === 'halb'));
});
await pruefe('sehr lange Texte und seltsame Kennungen', async () => {
  const worte = Array.from({ length: 250_000 }, (_, i) => `Wort${(i * 7919) % 10007}`).join(' ');
  await sende(bert, { ablage: 'notes', id: 'lang/../ä?#', neu: true, felder: { body: worte } });
  const z = (await lies(bert)).at(-1);
  assert.equal(z.id, 'lang/../ä?#');
  assert.equal(z.daten.body, worte);
  await sende(bert, { ablage: 'notes', id: 'lang/../ä?#', felder: { pinned: true } });
  assert.equal((await lies(bert)).at(-1).daten.body.length, worte.length);
});
await pruefe('Dateien: eigener Ordner ja, fremder nein', async () => {
  const p = `konten/${anna.ich}/bild`;
  await st.uploadBytes(anna.datei(p), new Uint8Array([1]));
  await st.uploadBytes(anna.datei(p), new Uint8Array([1, 2]));
  assert.equal((await st.getBytes(anna.datei(p))).byteLength, 2);
  assert.deepEqual((await st.listAll(anna.datei(`konten/${anna.ich}`))).items.map((i) => i.name), ['bild']);
  for (const c of [bert, fremd]) {
    assert.equal(await code(() => st.getBytes(c.datei(p))), 'storage/unauthorized');
    assert.equal(await code(() => st.uploadBytes(c.datei(p), new Uint8Array([9]))), 'storage/unauthorized');
    assert.equal(await code(() => st.deleteObject(c.datei(p))), 'storage/unauthorized');
    assert.equal(await code(() => st.listAll(c.datei(`konten/${anna.ich}`))), 'storage/unauthorized');
  }
  assert.equal(await code(() => st.uploadBytes(anna.datei('anderswo'), new Uint8Array([1]))), 'storage/unauthorized');
  assert.equal(await code(() => st.uploadBytes(anna.datei(`konten/${anna.ich}/gross`), new Uint8Array(50 * 1024 * 1024 + 1))), 'storage/unauthorized');
});
await pruefe('ein anderes Gerät erfährt von der Änderung, ein anderes Konto nicht', async () => {
  const gehoert = [];
  let fehler = null;
  const ab = [
    fs.onSnapshot(fs.doc(anna.db, 'konten', anna.ich), (s) => gehoert.push(s.data()?.stand)),
    fs.onSnapshot(fs.doc(bert.db, 'konten', anna.ich), () => {}, (e) => (fehler = e.code)),
  ];
  await warte(() => gehoert.length > 0 && fehler);
  const stand = await sende(anna, { ablage: 'tasks', id: 't0', felder: { i: 100 } });
  await warte(() => gehoert.includes(stand));
  ab.forEach((f) => f());
  assert.ok(gehoert.includes(stand), 'nichts angekommen');
  assert.equal(fehler, 'permission-denied');
});

// ─── Mitteilungen ───────────────────────────────────────────────────────────
const { subtle } = globalThis.crypto;
const b64 = (b) => Buffer.from(b).toString('base64url');
const paar = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const oeffentlich = new Uint8Array(await subtle.exportKey('raw', paar.publicKey));
const geheim = crypto.getRandomValues(new Uint8Array(16));
const hkdf = async (ikm, salt, info, n) =>
  subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8);
async function entschluesseln(k) {
  const eigen = k.subarray(21, 86);
  const shared = await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', eigen, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, paar.privateKey, 256);
  const ikm = await hkdf(shared, geheim, Buffer.concat([Buffer.from('WebPush: info\0'), oeffentlich, eigen]), 32);
  const key = await subtle.importKey('raw', await hkdf(ikm, k.subarray(0, 16), Buffer.from('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
  const iv = await hkdf(ikm, k.subarray(0, 16), Buffer.from('Content-Encoding: nonce\0'), 12);
  return JSON.parse(Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv }, key, k.subarray(86))).subarray(0, -1).toString());
}
const post = [];
let status = 201;
const dienstNachbau = createServer((q, a) => {
  const teile = [];
  q.on('data', (d) => teile.push(d)).on('end', () => {
    post.push({ pfad: q.url, kopf: q.headers, rumpf: Buffer.concat(teile) });
    a.writeHead(status).end();
  });
});
await new Promise((r) => dienstNachbau.listen(0, '127.0.0.1', r));
const adresse = (n) => `http://127.0.0.1:${dienstNachbau.address().port}/${n}`;
const plan = (...x) => ({ plan: x.map(([tag, inSek, inhalt = {}]) => ({ tag, faellig: new Date(Date.now() + inSek * 1000).toISOString(), inhalt: { title: tag, url: '/heute', ...inhalt } })) });
const planVon = async (c) => {
  const d = (await D.doc(`plaene/${c.ich}`).get()).data();
  return { offen: JSON.parse(d.offen), gesendet: JSON.parse(d.gesendet), naechste: d.naechste };
};
/** Statt eine Stunde zu warten: den Plan eine Stunde früher stellen. */
const vorspulen = async (c) => {
  const p = await planVon(c);
  const at = Date.now() - 1000;
  await D.doc(`plaene/${c.ich}`).update({ offen: JSON.stringify(p.offen.map((e) => ({ ...e, at }))), naechste: hol('firebase-admin/firestore').Timestamp.fromMillis(at) });
};
const geraete = async (c) => (await D.collection('geraete').where('uid', '==', c.ich).get()).size;

await pruefe('Schlüssel: immer derselbe', async () => {
  const beide = await Promise.all([anna, bert, anna].map((c) => c.rufe('push', { was: 'schluessel' })));
  assert.equal(new Set(beide.map((b) => b.schluessel)).size, 1);
  assert.equal(Buffer.from(beide[0].schluessel, 'base64url').length, 65);
});
await pruefe('Geräte: nur https, abmelden nur das eigene, Kontowechsel', async () => {
  const g = { was: 'anmelden', endpunkt: 'https://push.example/x', p256dh: 'a', auth: 'b' };
  assert.equal(await code(() => anna.rufe('push', { ...g, endpunkt: adresse('x') })), 'functions/invalid-argument');
  await anna.rufe('push', g);
  await bert.rufe('push', { was: 'abmelden', endpunkt: g.endpunkt });
  assert.equal(await geraete(anna), 1);
  await bert.rufe('push', g);
  assert.deepEqual([await geraete(anna), await geraete(bert)], [0, 1]);
  await bert.rufe('push', { was: 'abmelden', endpunkt: g.endpunkt });
  assert.equal(await geraete(bert), 0);
});
const kennung = (e) => createHash('sha256').update(e).digest('hex');
for (const n of ['g1', 'g2']) await D.collection('geraete').doc(kennung(adresse(n))).set({ uid: anna.ich, endpunkt: adresse(n), p256dh: b64(oeffentlich), auth: b64(geheim) });
await pruefe('fällig heißt verschickt: an beide Geräte, einmal, lesbar nur dort', async () => {
  await anna.rufe('plan', plan(['weg', 3600]));
  await anna.rufe('plan', plan(['Zahnarzt – 10 Uhr', 3600, { body: 'ä'.repeat(3000), taskId: 'a' }]));
  assert.equal(await verschicken(), 0);
  await vorspulen(anna);
  await Promise.all([verschicken(), verschicken()]);
  await verschicken();
  assert.deepEqual(post.map((p) => p.pfad).sort(), ['/g1', '/g2']);
  const m = await entschluesseln(post[0].rumpf);
  assert.deepEqual([m.title, m.tag, m.taskId, m.body.length], ['Zahnarzt – 10 Uhr', 'Zahnarzt – 10 Uhr', 'a', 400]);
  assert.match(post[0].kopf.authorization, /^vapid t=.+, k=.+/);
  assert.ok(!post[0].rumpf.includes('Zahnarzt'));
});
await pruefe('schon Verschicktes kommt mit dem nächsten Plan nicht noch einmal', async () => {
  await anna.rufe('plan', plan(['Zahnarzt – 10 Uhr', 3600]));
  const p = await planVon(anna);
  assert.deepEqual([p.offen.length, p.naechste], [0, null]);
});
await pruefe('Dienst gestört: zurückgelegt, höchstens fünfmal. Gerät weg: vergessen', async () => {
  status = 503;
  await anna.rufe('plan', plan(['später', 3600]));
  await vorspulen(anna);
  await verschicken();
  assert.equal((await planVon(anna)).offen[0]?.versuche, 1);
  for (let i = 0; i < 4; i += 1) await verschicken();
  assert.equal((await planVon(anna)).offen.length, 0);
  status = 410;
  await anna.rufe('plan', plan(['noch einer', 3600]));
  await vorspulen(anna);
  await verschicken();
  assert.equal(await geraete(anna), 0);
});
await pruefe('ein übergroßer Plan verliert nur das Fernste', async () => {
  await bert.rufe('plan', plan(...Array.from({ length: 1000 }, (_, i) => [`x${i}`, 3600 + i, { body: '😀'.repeat(400) }])));
  const p = await planVon(bert);
  assert.ok(p.offen.length > 300 && p.offen[0].tag === 'x0');
});

// ─── iPhone-Kalender ────────────────────────────────────────────────────────

const apple = nachbau();
await apple.starten();
const { welt, HEIM } = apple;
const termin = (uid, titel) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART:20270101T100000Z\r\nSUMMARY:${titel}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
// `grund` ist Beiwerk für die Anzeige; geprüft wird, was die App daraus macht.
const ruf = async (c, was, d = {}) => {
  const { grund: _, ...r } = await c.rufe('icloud', { was, ...d });
  return r;
};
const zugang = { benutzer: ' Ich@iCloud.example', kennwort: 'abcd-efgh ijkl-mnop'.replace(/-/g, '') };

await pruefe('icloud: nicht verbunden, falsches Passwort, Störung bei Apple', async () => {
  assert.deepEqual(await ruf(anna, 'kalender'), { fehler: 'getrennt' });
  assert.deepEqual(await ruf(anna, 'verbinden', { ...zugang, kennwort: 'falsch' }), { fehler: 'kennwort' });
  assert.deepEqual(await ruf(anna, 'verbinden', { benutzer: 'x', kennwort: '' }), { fehler: 'kennwort' });
  welt.stoerung = 503;
  assert.deepEqual(await ruf(anna, 'verbinden', zugang), { fehler: 'netz' });
  welt.stoerung = null;
  assert.equal((await D.doc(`icloud/${anna.ich}`).get()).exists, false);
});
await pruefe('icloud: verbinden findet die Kalender, ohne Erinnerungslisten', async () => {
  const r = await ruf(anna, 'verbinden', zugang);
  assert.deepEqual(r.kalender.map((k) => [k.name, k.farbe, k.schreibbar, k.marke]), [['Arbeit & Büro', '#FF2968', true, 'm-0'], ['Privat', '#1BADF8', true, 'm-0'], ['Verein', '#63DA38', false, 'm-0']]);
  assert.equal(r.benutzer, 'ich@icloud.example');
  assert.ok(!JSON.stringify([r, await ruf(anna, 'kalender')]).includes(welt.kennwort));
  assert.deepEqual(await ruf(bert, 'kalender'), { fehler: 'getrennt' });
});
await pruefe('icloud: anlegen, holen, ändern, löschen — nie über eine fremde Fassung', async () => {
  const pfad = `${HEIM}home/a%20&b.ics`;
  const { da } = await ruf(anna, 'schreiben', { pfad, ics: termin('a', 'eins & <zwei>'), etag: null });
  assert.equal(da.id, pfad);
  assert.match(da.ics, /SUMMARY:eins & <zwei>/);
  assert.match(da.ics, /Nachbau|UID:a/);
  assert.deepEqual(await ruf(anna, 'schreiben', { pfad, ics: termin('a', 'x'), etag: null }), { fehler: 'konflikt' });
  welt.setze(pfad, termin('a', 'vom iPhone'));
  assert.deepEqual(await ruf(anna, 'schreiben', { pfad, ics: termin('a', 'x'), etag: da.etag }), { fehler: 'konflikt' });
  assert.deepEqual(await ruf(anna, 'loeschen', { pfad, etag: da.etag }), { fehler: 'konflikt' });
  const jetzt = (await ruf(anna, 'inhalt', { kalender: `${HEIM}home/` })).da;
  assert.deepEqual(jetzt, [{ id: pfad, etag: welt.dateien.get(pfad).etag }]);
  assert.deepEqual((await ruf(anna, 'holen', { pfade: [pfad, `${HEIM}home/fehlt.ics`] })).da.map((x) => x.id), [pfad]);
  assert.deepEqual(await ruf(anna, 'loeschen', { pfad, etag: jetzt[0].etag }), {});
  assert.deepEqual(await ruf(anna, 'loeschen', { pfad, etag: jetzt[0].etag }), {});
  assert.deepEqual(await ruf(anna, 'schreiben', { pfad, ics: termin('a', 'x'), etag: jetzt[0].etag }), { fehler: 'konflikt' });
  assert.deepEqual(await ruf(anna, 'schreiben', { pfad: `${HEIM}geteilt/x.ics`, ics: termin('x', 'x'), etag: null }), { fehler: 'abgelehnt' });
});
await pruefe('icloud: Launen des Servers machen einen vollen Kalender nicht leer', async () => {
  const home = `${HEIM}home/`;
  const pfade = [`${home}eins%40example.com.ics`, `${home}zwei.ics`];
  welt.setze(pfade[0], termin('eins', 'mit \u000b Steuerzeichen'));
  welt.setze(pfade[1], termin('zwei', 'Zwei'));
  const alles = async () => {
    const { da } = await ruf(anna, 'inhalt', { kalender: home });
    const r = await ruf(anna, 'holen', { pfade: da.map((x) => x.id) });
    assert.deepEqual(r.offen, []);
    assert.deepEqual(r.da.map((x) => x.id).sort(), pfade);
    for (const x of r.da) assert.equal(x.etag, welt.dateien.get(x.id).etag);
  };
  await alles();
  welt.sucheLeer = true;
  await alles();
  welt.paketLeer = true;
  await alles();
  welt.sucheLeer = false;
  welt.paketLeer = false;
  for (const p of pfade) welt.loesche(p);
  assert.deepEqual((await ruf(anna, 'inhalt', { kalender: home })).da, []);
});
await pruefe('icloud: nur im eigenen Kalenderordner, nie ein ganzer Kalender', async () => {
  const vorher = welt.protokoll.length;
  for (const pfad of ['/43/calendars/home/a.ics', `${HEIM}../../43/x.ics`, 'https://boese.example/42/calendars/x.ics', '//boese.example/42/calendars/x.ics', `${HEIM}home/`, HEIM, `${HEIM}home/a.ics?x`, null]) {
    for (const was of ['loeschen', 'schreiben']) assert.equal(await code(() => ruf(anna, was, { pfad, ics: termin('a', 'x') })), 'functions/invalid-argument', `${was} ${pfad}`);
  }
  assert.equal(await code(() => ruf(anna, 'sonstwas')), 'functions/invalid-argument');
  assert.equal(welt.protokoll.length, vorher);
  const { istApple } = await import('../functions/lib/icloud.js');
  assert.equal(istApple(new URL('https://caldav.icloud.com.boese.example/')), false);
});
await pruefe('icloud: widerrufenes Passwort, dann trennen', async () => {
  const alt = welt.kennwort;
  welt.kennwort = 'widerrufen';
  assert.deepEqual(await ruf(anna, 'kalender'), { fehler: 'kennwort' });
  welt.kennwort = alt;
  await ruf(bert, 'verbinden', zugang);
  await ruf(bert, 'trennen');
  assert.equal((await D.doc(`icloud/${bert.ich}`).get()).exists, false);
  assert.equal((await D.doc(`icloud/${anna.ich}`).get()).exists, true);
});

// ─── Google-Kalender ────────────────────────────────────────────────────────

const PRIVAT = '/calendar/ical/ich%40gmail.example/private-0123456789abcdef/basic.ics';
const googleDatei = (titel) => `BEGIN:VCALENDAR\r\nX-WR-CALNAME:Privat\\, Übriges\r\nBEGIN:VEVENT\r\nDTSTART:20270112T090000Z\r\nDTSTAMP:@ABRUF@\r\nUID:g1\r\nSUMMARY:${titel}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
const gruf = (c, was, d = {}) => c.rufe('google', { was, ...d });
await pruefe('google: nur echte Kalenderadressen, sonst fragt der Server nirgends an', async () => {
  const { adresse } = await import('../functions/lib/google.js');
  const gut = `https://calendar.google.com${PRIVAT}`;
  assert.deepEqual(adresse(` ${gut}\n`), { pfad: PRIVAT, von: 'ich@gmail.example' });
  assert.deepEqual(adresse(gut.replace('https', 'webcal')), adresse(gut));
  for (const x of ['', null, 'ich@gmail.com', gut.replace('https', 'http'), gut.replace('google.com', 'google.com.boese.example'), gut.replace('google.com', 'google.com:8443'), gut.replace('google.com/', 'google.com@169.254.169.254/'), 'https://calendar.google.com/calendar/u/0/r', 'https://calendar.google.com/calendar/ical/../../x/public/basic.ics', 'http://127.0.0.1:8099/x']) assert.equal(adresse(x), null, String(x));
  const vorher = welt.protokoll.length;
  assert.deepEqual(await gruf(anna, 'dazu', { adresse: 'http://127.0.0.1:8099/calendar/ical/a@b/public/basic.ics' }), { fehler: 'form' });
  assert.equal(welt.protokoll.length, vorher);
});
await pruefe('google: verbinden, holen, nur Neues — die Adresse kommt nie zurück', async () => {
  const adr = `https://calendar.google.com${PRIVAT}`;
  assert.deepEqual(await gruf(anna, 'dazu', { adresse: adr }), { fehler: 'adresse' });
  welt.google.set(PRIVAT, googleDatei('eins'));
  const r = await gruf(anna, 'dazu', { adresse: adr });
  assert.deepEqual(r.kalender, [{ id: r.neu, von: 'ich@gmail.example', name: 'Privat, Übriges' }]);
  const eins = await gruf(anna, 'holen', { id: r.neu, marke: null });
  assert.match(eins.ics, /SUMMARY:eins/);
  assert.deepEqual(await gruf(anna, 'holen', { id: r.neu, marke: eins.marke }), { gleich: true });
  welt.google.set(PRIVAT, googleDatei('zwei'));
  const zwei = await gruf(anna, 'holen', { id: r.neu, marke: eins.marke });
  assert.match(zwei.ics, /SUMMARY:zwei/);
  assert.ok(!JSON.stringify([r, eins, zwei, await gruf(anna, 'liste')]).includes('0123456789abcdef'));
  // Bei Google zurückgesetzt, neue Adresse: derselbe Kalender.
  welt.google.clear();
  assert.deepEqual(await gruf(anna, 'holen', { id: r.neu, marke: null }), { fehler: 'adresse' });
  const neu = PRIVAT.replace('0123', 'ffff');
  welt.google.set(neu, googleDatei('drei'));
  const r2 = await gruf(anna, 'dazu', { adresse: `https://calendar.google.com${neu}` });
  assert.equal(r2.kalender.length, 1);
  assert.equal(r2.neu, r.neu);
  welt.stoerung = 503;
  assert.deepEqual(await gruf(anna, 'holen', { id: r.neu, marke: null }), { fehler: 'netz' });
  welt.stoerung = null;
});
await pruefe('google: jeder nur seine, entfernen, mit dem Konto weg', async () => {
  const [{ id }] = (await gruf(anna, 'liste')).kalender;
  assert.deepEqual(await gruf(bert, 'liste'), { kalender: [] });
  assert.equal(await code(() => gruf(bert, 'holen', { id })), 'functions/invalid-argument');
  await gruf(bert, 'weg', { id });
  assert.equal((await gruf(anna, 'liste')).kalender.length, 1);
  assert.deepEqual(await gruf(anna, 'weg', { id }), { kalender: [] });
  assert.equal((await D.doc(`google/${anna.ich}`).get()).exists, false);
  await gruf(anna, 'dazu', { adresse: `https://calendar.google.com${PRIVAT.replace('0123', 'ffff')}` });
});

const GVON = '/caldav/v2/ich%40gmail.example/events/';
const gk = async (c, was, d = {}) => {
  const { grund: _, ...r } = await c.rufe('googleKonto', { was, ...d });
  return r;
};
/** Mit Herkunft, wie aus dem Browser: dorthin führt der Rückweg. */
const anmelden = async (c, d = {}) => {
  const r = await fetch(`http://127.0.0.1:5001/${projectId}/europe-west3/googleKonto`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://stoa.example', Authorization: `Bearer ${await c.auth.currentUser.getIdToken()}` },
    body: JSON.stringify({ data: { was: 'anmelden', ...d } }),
  });
  return (await r.json()).result;
};
/** Wie der Browser: zu Google, von dort zurück zur Function. */
const beiGoogle = async (url, aendern = (u) => u) => {
  const r = await fetch(url, { redirect: 'manual' });
  const z = await fetch(aendern(r.headers.get('location')), { redirect: 'manual' });
  return { status: z.status, text: await z.text(), ziel: z.headers.get('location'), url: r.headers.get('location') };
};
await pruefe('google-anmeldung: nur mit richtigen Angaben, jede gilt einmal', async () => {
  welt.stoerung = null;
  assert.deepEqual(await gk(anna, 'kalender'), { fehler: 'getrennt' });
  const st = await gk(anna, 'stand');
  assert.deepEqual([st.bereit, st.rueckweg.endsWith('/europe-west3/googleZurueck')], [false, true]);
  assert.deepEqual(await gk(anna, 'anmelden'), { fehler: 'id' });
  assert.deepEqual(await gk(anna, 'anmelden', { id: 'x', geheim: welt.client.geheim }), { fehler: 'id' });
  assert.deepEqual(await gk(anna, 'anmelden', { id: welt.client.id, geheim: 'kurz' }), { fehler: 'geheim' });
  const { url } = await gk(anna, 'anmelden', { ...welt.client, geheim: 'GOCSPX-verschrieben' });
  const q = new URL(url).searchParams;
  assert.deepEqual([q.get('scope'), q.get('access_type'), q.get('prompt'), q.get('code_challenge_method'), q.get('redirect_uri')], ['https://www.googleapis.com/auth/calendar', 'offline', 'consent', 'S256', st.rueckweg]);
  assert.equal(url.includes('GOCSPX'), false);
  assert.match((await beiGoogle(url)).text, /Clientschlüssel stimmt nicht/);
  // Abgebrochen, zu wenig erlaubt, Schnittstelle aus: jedes sagt, was zu tun ist.
  welt.abbruch = true;
  assert.match((await beiGoogle((await gk(anna, 'anmelden', welt.client)).url)).text, /abgebrochen/);
  welt.abbruch = false;
  // Die Angaben sind gemerkt: Google zeigt den Schlüssel nur einmal.
  assert.equal((await gk(anna, 'stand')).bereit, true);
  const bereich = welt.bereich;
  welt.bereich = 'openid';
  assert.match((await beiGoogle((await gk(anna, 'anmelden')).url)).text, /Häkchen/);
  welt.bereich = bereich;
  welt.ausgeschaltet = true;
  assert.match((await beiGoogle((await gk(anna, 'anmelden')).url)).text, /CalDAV API/);
  welt.ausgeschaltet = false;
  assert.deepEqual(await gk(anna, 'kalender'), { fehler: 'getrennt' });
  // Fremde Kennung, falsche Zahl, zum zweiten Mal: nichts davon verbindet.
  const { url: gut } = await anmelden(anna);
  for (const f of [(u) => u.replace(anna.ich, bert.ich), (u) => u.replace(/state=[^&]*/, `state=${anna.ich}.falsch`), (u) => u.replace(/state=[^&]*/, ''), (u) => u.replace(/state=[^&]*/, 'state=a%2Fb.c')]) assert.match((await beiGoogle(gut, f)).text, /zu lange gedauert/);
  const r = await beiGoogle(gut);
  assert.deepEqual([r.status, r.ziel.endsWith('/einstellungen')], [302, true]);
  assert.ok(r.ziel.startsWith('https://stoa.example/'));
  assert.match(await (await fetch(r.url, { redirect: 'manual' })).text(), /zu lange gedauert/);
});
await pruefe('google-anmeldung: Kalender in Googles Reihenfolge, mit Rechten und Fassung', async () => {
  const r = await gk(anna, 'kalender');
  assert.equal(r.benutzer, 'ich@gmail.example');
  assert.deepEqual(r.kalender.map((k) => [k.name, k.schreibbar, k.leise]), [['Mein Google', true, false], ['Verein', false, false], ['Familie', true, false], ['Altes', true, true], ['Feiertage in Österreich', false, true]]);
  assert.equal(r.kalender[0].id, GVON);
  assert.ok(r.kalender.every((k) => k.marke));
  assert.equal(JSON.stringify(r).includes('GOCSPX'), false);
});
await pruefe('google-anmeldung: anlegen, ändern, löschen — nie über eine fremde Fassung', async () => {
  const pfad = `${GVON}t1.ics`;
  const ics = (t) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:t1\r\nDTSTAMP:20270101T000000Z\r\nDTSTART:20270112T090000Z\r\nSUMMARY:${t}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  const marke = (await gk(anna, 'kalender')).kalender[0].marke;
  const { da } = await gk(anna, 'schreiben', { pfad, ics: ics('eins'), etag: null });
  assert.match(da.ics, /SUMMARY:eins/);
  assert.notEqual((await gk(anna, 'kalender')).kalender[0].marke, marke);
  // Google schriebe hier drüber: die Function sieht vorher nach.
  assert.deepEqual(await gk(anna, 'schreiben', { pfad, ics: ics('zwei'), etag: null }), { fehler: 'konflikt' });
  assert.match(welt.dateien.get(pfad).ics, /SUMMARY:eins/);
  assert.deepEqual(await gk(anna, 'schreiben', { pfad, ics: ics('zwei'), etag: '"alt"' }), { fehler: 'konflikt' });
  const zwei = (await gk(anna, 'schreiben', { pfad, ics: ics('zwei'), etag: da.etag })).da;
  assert.deepEqual((await gk(anna, 'inhalt', { kalender: GVON })).da, [{ id: pfad, etag: zwei.etag }]);
  assert.equal((await gk(anna, 'holen', { pfade: [pfad] })).da[0].ics, zwei.ics);
  assert.deepEqual(await gk(anna, 'schreiben', { pfad: `/caldav/v2/${encodeURIComponent('verein@group.calendar.google.com')}/events/x.ics`, ics: ics('nein'), etag: null }), { fehler: 'abgelehnt' });
  assert.equal(await code(() => gk(anna, 'loeschen', { pfad: GVON })), 'functions/invalid-argument');
  assert.equal(await code(() => gk(anna, 'holen', { pfade: ['/42/calendars/home/x.ics'] })), 'functions/invalid-argument');
  assert.deepEqual(await gk(anna, 'loeschen', { pfad, etag: da.etag }), { fehler: 'konflikt' });
  assert.deepEqual(await gk(anna, 'loeschen', { pfad, etag: zwei.etag }), {});
  assert.equal(welt.dateien.has(pfad), false);
});
await pruefe('google-anmeldung: abgelaufene Marke erneuert sich, entzogene braucht dich', async () => {
  welt.zugriff.clear();
  assert.equal((await gk(anna, 'kalender')).benutzer, 'ich@gmail.example');
  welt.stoerung = 503;
  assert.deepEqual(await gk(anna, 'kalender'), { fehler: 'netz' });
  welt.stoerung = null;
  assert.deepEqual(await gk(bert, 'kalender'), { fehler: 'getrennt' });
  welt.zugriff.clear();
  welt.dauer.clear();
  assert.deepEqual(await gk(anna, 'kalender'), { fehler: 'kennwort' });
  // Neu angemeldet, ohne etwas einzutragen; als App am Home-Bildschirm ohne Sprung.
  const r = await beiGoogle((await gk(anna, 'anmelden', { eigenes: true })).url);
  assert.deepEqual([r.status, r.ziel], [200, null]);
  assert.match(r.text, /Schließ dieses Fenster/);
  assert.equal((await gk(anna, 'kalender')).kalender.length, 5);
});
await pruefe('google-anmeldung: Adressen und Anmeldung stören einander nicht; Trennen widerruft', async () => {
  const p = PRIVAT.replace('0123', 'eeee');
  welt.google.set(p, googleDatei('daneben'));
  const { neu } = await gruf(anna, 'dazu', { adresse: `https://calendar.google.com${p}` });
  assert.equal((await gk(anna, 'kalender')).kalender.length, 5);
  await gruf(anna, 'weg', { id: neu });
  assert.equal((await gk(anna, 'kalender')).kalender.length, 5);
  await gruf(anna, 'dazu', { adresse: `https://calendar.google.com${p}` });
  assert.equal(welt.dauer.size, 1);
  assert.deepEqual(await gk(anna, 'trennen'), {});
  assert.equal(welt.dauer.size, 0);
  assert.deepEqual(await gk(anna, 'kalender'), { fehler: 'getrennt' });
  assert.deepEqual(Object.keys((await D.doc(`google/${anna.ich}`).get()).data()), ['kalender']);
  await gruf(anna, 'weg', { id: neu });
  assert.equal((await D.doc(`google/${anna.ich}`).get()).exists, false);
  // Beides wieder da: mit dem Konto muss es gehen.
  await gruf(anna, 'dazu', { adresse: `https://calendar.google.com${p}` });
  assert.equal((await beiGoogle((await anmelden(anna, welt.client)).url)).status, 302);
  assert.equal(welt.dauer.size, 1);
});
await pruefe('Konto gelöscht: alles mit ihm, und nur mit ihm', async () => {
  await D.collection('geraete').doc('g3').set({ uid: anna.ich, endpunkt: 'https://x', p256dh: '', auth: '' });
  await st.uploadBytes(bert.datei(`konten/${bert.ich}/bleibt`), new Uint8Array([1]));
  const vorher = (await lies(bert)).length;
  await nutzer.deleteUser(anna.ich);
  assert.deepEqual(await aufraeumen(), [anna.ich]);
  assert.equal((await D.collection(`konten/${anna.ich}/zeilen`).get()).size, 0);
  assert.equal(welt.dauer.size, 0);
  for (const wo of ['plaene', 'icloud', 'google']) assert.equal((await D.doc(`${wo}/${anna.ich}`).get()).exists, false);
  assert.equal(await geraete(anna), 0);
  assert.equal((await eimerD.getFiles({ prefix: `konten/${anna.ich}/` }))[0].length, 0);
  assert.equal((await lies(bert)).length, vorher);
  assert.equal((await eimerD.getFiles({ prefix: `konten/${bert.ich}/` }))[0].length, 1);
});
await apple.stoppen();
await nutzer.deleteUser(bert.ich);
await aufraeumen();
await Promise.all([anna, bert, fremd].map((c) => deleteApp(c.app)));
console.log(rot ? `\n${rot} rot` : '\nalles grün');
process.exit(rot ? 1 : 0);
