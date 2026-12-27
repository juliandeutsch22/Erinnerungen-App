// supabase-pruefen.mjs — die Serverseite gegen einen echten, örtlichen Stapel:
//
//   npx supabase@2.119.0 start && npm run pruefen:supabase
//
// Legt Konten an und löscht sie wieder; spricht nur mit dem örtlichen Stapel.
//
// Drei Fragen: Kommt jemand an fremde Daten? Führt `aendern` richtig zusammen?
// Kommt eine fällige Mitteilung verschlüsselt beim Gerät an?
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const umgebung = Object.fromEntries(
  execFileSync('npx', ['--yes', 'supabase@2.119.0', 'status', '-o', 'env'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    .split('\n').map((z) => /^(\w+)="(.*)"$/.exec(z)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const { API_URL, ANON_KEY, SERVICE_ROLE_KEY } = umgebung;
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_stoa', 'psql', '-U', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: s, encoding: 'utf8' }).trim();
const neu = (k = ANON_KEY) => createClient(API_URL, k, { auth: { persistSession: false } });
const dienst = neu(SERVICE_ROLE_KEY);
let rot = 0;
const pruefe = async (name, tun) => {
  try {
    await tun();
    console.log('ok  ', name);
  } catch (e) {
    rot += 1;
    console.log('ROT ', name, '\n     ', e.message.split('\n').slice(0, 6).join('\n      '));
  }
};
const gut = ({ data, error }) => {
  assert.equal(error, null, error?.message);
  return data;
};
const konten = [];
async function konto(name) {
  const email = `${name}-${Date.now()}@example.com`;
  const { user } = gut(await dienst.auth.admin.createUser({ email, password: 'passwort-lang', email_confirm: true }));
  konten.push(user.id);
  const c = neu();
  gut(await c.auth.signInWithPassword({ email, password: 'passwort-lang' }));
  return Object.assign(c, { ich: user.id, email });
}

const anna = await konto('anna');
const bert = await konto('bert');
const fremd = neu();
const lies = async (c, ab = 0) => gut(await c.from('zeilen').select('ablage,id,daten,geloescht,stand').gt('stand', ab).order('stand'));
const sende = async (c, ...p) => gut(await c.rpc('aendern', { p_aenderungen: p }));

await pruefe('Registrieren ist zu', async () => {
  const { error } = await fremd.auth.signUp({ email: `x${Date.now()}@example.com`, password: 'passwort-lang' });
  assert.equal(error?.code, 'signup_disabled');
});
await pruefe('ohne Anmeldung: nichts lesen, nichts schreiben', async () => {
  assert.ok((await fremd.from('zeilen').select()).error);
  assert.ok((await fremd.from('staende').select()).error);
  for (const [f, p] of [['aendern', { p_aenderungen: [] }], ['plan_setzen', { p_plan: [] }], ['push_abmelden', { p_endpunkt: 'x' }], ['push_anmelden', { p_endpunkt: 'https://x', p_p256dh: '', p_auth: '' }]]) {
    assert.equal((await fremd.rpc(f, p)).error?.code, '42501', f);
  }
});
await pruefe('angemeldet: nur über aendern schreiben, nichts vom Dienst rufen', async () => {
  assert.ok((await anna.from('zeilen').insert({ user_id: anna.ich, ablage: 'tasks', id: 'x', stand: 1 })).error);
  assert.ok((await anna.from('zeilen').delete().eq('user_id', anna.ich)).error);
  for (const [f, p] of [['mitteilungen_abholen', { p_geheimnis: 'x' }], ['geraet_vergessen', { p_endpunkt: 'x' }], ['mitteilung_zurueck', { p_user: bert.ich, p_tag: 'x' }], ['versand_einrichten', { p_url: 'x', p_oeffentlich: 'x', p_privat: {} }]]) {
    assert.equal((await anna.rpc(f, p)).error?.code, '42501', f);
  }
});
await pruefe('zwei Konten, dieselbe Kennung: jeder sieht nur seins', async () => {
  await sende(anna, { ablage: 'notes', id: 'n', neu: true, felder: { body: 'Annas Notiz', tags: ['a'] } });
  await sende(bert, { ablage: 'notes', id: 'n', neu: true, felder: { body: 'Berts Notiz' } });
  assert.deepEqual((await lies(anna)).map((z) => z.daten.body), ['Annas Notiz']);
  assert.deepEqual((await lies(bert)).map((z) => z.daten.body), ['Berts Notiz']);
  assert.equal(gut(await anna.from('staende').select()).length, 1);
});
await pruefe('feldweise zusammenführen, Feld entfernen, löschen, zurückholen', async () => {
  const ab = await sende(anna, { ablage: 'notes', id: 'n', felder: { pinned: true }, weg: ['tags'] });
  assert.deepEqual((await lies(anna)).at(-1).daten, { body: 'Annas Notiz', pinned: true });
  await sende(anna, { ablage: 'notes', id: 'n', geloescht: true });
  await sende(anna, { ablage: 'notes', id: 'n', felder: { body: 'spät' } });
  const [z] = await lies(anna, ab);
  assert.deepEqual([z.geloescht, z.daten], [true, {}]);
  await sende(anna, { ablage: 'notes', id: 'n', neu: true, felder: { body: 'wieder da' } });
  assert.deepEqual((await lies(anna, ab)).map((x) => [x.geloescht, x.daten]), [[false, { body: 'wieder da' }]]);
});
await pruefe('gleichzeitiges Schreiben: kein Stand doppelt, keiner fehlt', async () => {
  const vorher = (await lies(anna)).at(-1).stand;
  await Promise.all(Array.from({ length: 20 }, (_, i) => sende(anna, { ablage: 'tasks', id: `t${i}`, neu: true, felder: { i } }, { ablage: 'tasks', id: `u${i}`, neu: true, felder: { i } })));
  const st = (await lies(anna, vorher)).map((z) => z.stand);
  assert.deepEqual(st, Array.from({ length: 40 }, (_, i) => vorher + 1 + i));
});
await pruefe('unbekannte Ablage wird als Inhalt abgelehnt, das Paket ganz verworfen', async () => {
  const { error } = await anna.rpc('aendern', { p_aenderungen: [{ ablage: 'tasks', id: 'halb', neu: true, felder: {} }, { ablage: 'quatsch', id: 'x', neu: true, felder: {} }] });
  assert.match(error.code, /^23/);
  assert.ok(!(await lies(anna)).some((z) => z.id === 'halb'));
});
await pruefe('Dateien: eigener Ordner ja, fremder nein, öffentlich nie', async () => {
  const eimer = (c) => c.storage.from('dateien');
  gut(await eimer(anna).upload(`${anna.ich}/bild`, new Blob(['x']), { upsert: true }));
  gut(await eimer(anna).upload(`${anna.ich}/bild`, new Blob(['xy']), { upsert: true }));
  assert.ok((await eimer(bert).download(`${anna.ich}/bild`)).error);
  assert.ok((await eimer(fremd).download(`${anna.ich}/bild`)).error);
  assert.ok((await eimer(bert).upload(`${anna.ich}/bild2`, new Blob(['x']))).error);
  assert.deepEqual((await eimer(bert).remove([`${anna.ich}/bild`])).data, []);
  assert.deepEqual(gut(await eimer(bert).list(anna.ich)), []);
  assert.equal((await fetch(`${API_URL}/storage/v1/object/public/dateien/${anna.ich}/bild`)).ok, false);
  assert.equal(await gut(await eimer(anna).download(`${anna.ich}/bild`)).text(), 'xy');
});
await pruefe('ein anderes Gerät erfährt von der Änderung, ein anderes Konto nicht', async () => {
  const hoere = (c, wen) =>
    new Promise((fertig, schief) => {
      const nachrichten = [];
      c.channel(`k${Math.random()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'staende', filter: `user_id=eq.${wen}` }, (n) => nachrichten.push(n))
        .subscribe((s) => s === 'SUBSCRIBED' && fertig(nachrichten));
      setTimeout(() => schief(new Error('keine Leitung')), 15000);
    });
  const [annas, berts] = await Promise.all([hoere(anna, anna.ich), hoere(bert, anna.ich)]);
  for (let i = 0; i < 20 && annas.length === 0; i += 1) {
    await sende(anna, { ablage: 'tasks', id: 't0', felder: { i: 100 + i } });
    await new Promise((r) => setTimeout(r, 500));
  }
  assert.ok(annas.length > 0, 'nichts angekommen');
  assert.equal(berts.length, 0);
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
await new Promise((r) => dienstNachbau.listen(0, '0.0.0.0', r));
const wirt = execFileSync('docker', ['network', 'inspect', 'supabase_network_stoa', '-f', '{{(index .IPAM.Config 0).Gateway}}'], { encoding: 'utf8' }).trim();
const adresse = (n) => `http://${wirt}:${dienstNachbau.address().port}/${n}`;
const plan = (...x) => x.map(([tag, inSek, inhalt = {}]) => ({ tag, faellig: new Date(Date.now() + inSek * 1000).toISOString(), inhalt: { title: tag, url: '/heute', ...inhalt } }));
const vorspulen = () => sql(`update app.mitteilungen set faellig = now() - interval '1 second' where user_id = '${anna.ich}' and gesendet_am is null; select app.mitteilungen_anstossen();`);
const warte = async (bed) => {
  for (let i = 0; i < 40 && !(await bed()); i += 1) await new Promise((r) => setTimeout(r, 250));
};

await pruefe('Schlüssel: nur angemeldet, und immer derselbe', async () => {
  const hol = (kopf) => fetch(`${API_URL}/functions/v1/mitteilungen`, { method: 'POST', headers: kopf, body: '{}' });
  assert.equal((await hol({})).status, 401);
  assert.equal((await hol({ Authorization: `Bearer ${ANON_KEY}` })).status, 401);
  assert.equal((await hol({ 'x-stoa-geheimnis': 'geraten' })).status, 401);
  const eins = gut(await anna.functions.invoke('mitteilungen', { body: {} })).schluessel;
  assert.equal(Buffer.from(eins, 'base64url').length, 65);
  assert.equal(gut(await bert.functions.invoke('mitteilungen', { body: {} })).schluessel, eins);
});
await pruefe('nur https-Geräte über die Schnittstelle', async () => {
  assert.ok((await anna.rpc('push_anmelden', { p_endpunkt: adresse('x'), p_p256dh: 'a', p_auth: 'b' })).error);
  gut(await anna.rpc('push_anmelden', { p_endpunkt: 'https://push.example/x', p_p256dh: 'a', p_auth: 'b' }));
  gut(await bert.rpc('push_abmelden', { p_endpunkt: 'https://push.example/x' }));
  assert.equal(sql("select count(*) from app.push_geraete where endpunkt = 'https://push.example/x'"), '1');
  gut(await anna.rpc('push_abmelden', { p_endpunkt: 'https://push.example/x' }));
  assert.equal(sql("select count(*) from app.push_geraete where endpunkt = 'https://push.example/x'"), '0');
});
for (const n of ['g1', 'g2']) sql(`insert into app.push_geraete (endpunkt, user_id, p256dh, auth) values ('${adresse(n)}', '${anna.ich}', '${b64(oeffentlich)}', '${b64(geheim)}')`);
await pruefe('fällig heißt verschickt: an beide Geräte, einmal, lesbar nur dort', async () => {
  gut(await anna.rpc('plan_setzen', { p_plan: plan(['weg', 3600]) }));
  gut(await anna.rpc('plan_setzen', { p_plan: plan(['Zahnarzt – 10 Uhr', 3600, { body: 'ä'.repeat(3000), taskId: 'a' }]) }));
  vorspulen();
  await warte(() => post.length >= 2);
  sql('select app.mitteilungen_anstossen()');
  await new Promise((r) => setTimeout(r, 700));
  assert.deepEqual(post.map((p) => p.pfad).sort(), ['/g1', '/g2']);
  const m = await entschluesseln(post[0].rumpf);
  assert.deepEqual([m.title, m.tag, m.taskId, m.body.length], ['Zahnarzt – 10 Uhr', 'Zahnarzt – 10 Uhr', 'a', 400]);
  assert.match(post[0].kopf.authorization, /^vapid t=.+, k=.+/);
  assert.ok(!post[0].rumpf.includes('Zahnarzt'));
});
await pruefe('schon Verschicktes kommt mit dem nächsten Plan nicht noch einmal', async () => {
  gut(await anna.rpc('plan_setzen', { p_plan: plan(['Zahnarzt – 10 Uhr', 3600]) }));
  assert.equal(sql(`select count(*) from app.mitteilungen where user_id = '${anna.ich}' and gesendet_am is null`), '0');
});
await pruefe('Dienst gestört: zurückgelegt. Gerät weg: vergessen', async () => {
  status = 503;
  gut(await anna.rpc('plan_setzen', { p_plan: plan(['später', 3600]) }));
  post.length = 0;
  vorspulen();
  const offen = () => sql(`select count(*) from app.mitteilungen where user_id = '${anna.ich}' and gesendet_am is null and versuche = 1`) === '1';
  await warte(offen);
  assert.ok(offen(), 'nicht zurückgelegt');
  status = 410;
  sql('select app.mitteilungen_anstossen()');
  const weg = () => sql(`select count(*) from app.push_geraete where user_id = '${anna.ich}'`) === '0';
  await warte(weg);
  assert.ok(weg(), 'noch angemeldet');
});
await pruefe('der Takt ist eingerichtet', () => {
  assert.equal(sql("select schedule from cron.job where jobname = 'stoa-mitteilungen' and active"), '* * * * *');
});
await pruefe('Konto gelöscht: alles mit ihm', async () => {
  gut(await anna.storage.from('dateien').remove([`${anna.ich}/bild`]));
  for (const id of konten) gut(await dienst.auth.admin.deleteUser(id));
  assert.equal(sql(`select (select count(*) from public.zeilen where user_id = '${anna.ich}') + (select count(*) from app.mitteilungen where user_id = '${anna.ich}')`), '0');
});
console.log(rot ? `\n${rot} rot` : '\nalles grün');
process.exit(rot ? 1 : 0);
