// web-bauen.mjs — baut die Web-App zum Ausliefern: `npm run build:web`.
//
//  1. expo export → dist/ (mit EXPO_PUBLIC_SUPABASE_* aus .env oder dem Ablauf)
//  2. dist/sw.js mit der Liste genau dieser Dateien (Offline-Betrieb)
//  3. dist/fassung.txt — womit der Ablauf prüft, ob die Fassung live ist
//  4. firebase.auslieferung.json — firebase.json, in der Inhaltsregel nur das
//     eigene Supabase-Projekt statt aller
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const wurzel = fileURLToPath(new URL('..', import.meta.url));
const dist = join(wurzel, 'dist');

// Dieselbe .env, die Expo beim Bauen liest — in der CI gibt es keine.
if (existsSync(join(wurzel, '.env.local'))) process.loadEnvFile(join(wurzel, '.env.local'));

// Der Schlüssel landet lesbar im Bundle. Mit dem Dienstschlüssel stünden alle
// Konten offen — lieber gar nicht bauen.
const schluessel = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const rolle = () => {
  try {
    return JSON.parse(Buffer.from(schluessel.split('.')[1], 'base64url').toString()).role;
  } catch {
    return null;
  }
};
if (schluessel && !schluessel.startsWith('sb_publishable_') && rolle() !== 'anon') {
  console.error('EXPO_PUBLIC_SUPABASE_ANON_KEY ist nicht der öffentliche Schlüssel (anon / publishable). Abgebrochen.');
  process.exit(1);
}

execFileSync('npx', ['expo', 'export', '--platform', 'web', '--clear'], { cwd: wurzel, stdio: 'inherit', shell: process.platform === 'win32' });

// Expo legt Schriften und Symbole unter assets/node_modules/ ab. Ordner dieses
// Namens lassen Firebase und viele andere Werkzeuge beim Hochladen aus.
if (existsSync(join(dist, 'assets', 'node_modules'))) {
  renameSync(join(dist, 'assets', 'node_modules'), join(dist, 'assets', 'pakete'));
  const js = join(dist, '_expo', 'static', 'js', 'web');
  for (const f of readdirSync(js).filter((n) => n.endsWith('.js'))) {
    const code = readFileSync(join(js, f), 'utf8');
    writeFileSync(join(js, f), code.replaceAll('/assets/node_modules/', '/assets/pakete/'));
  }
}

const dateien = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative(dist, join(e.parentPath, e.name)).split(sep).join('/'))
  // sw.js verwaltet sich selbst; die Fassung muss immer aus dem Netz kommen.
  .filter((f) => !['sw.js', 'metadata.json', 'fassung.txt'].includes(f))
  .sort();

const summe = createHash('sha256');
for (const f of dateien) summe.update(f).update(readFileSync(join(dist, f)));
const version = summe.digest('hex').slice(0, 16);

const vorlage = readFileSync(join(wurzel, 'scripts', 'sw.vorlage.js'), 'utf8');
writeFileSync(
  join(dist, 'sw.js'),
  vorlage
    .replace('__VERSION__', version)
    .replace('__DATEIEN__', JSON.stringify(dateien.map((f) => (f === 'index.html' ? '/' : `/${f}`)))),
);

const commit = (process.env.GITHUB_SHA ?? 'lokal').slice(0, 7);
const { expo } = JSON.parse(readFileSync(join(wurzel, 'app.json'), 'utf8'));
writeFileSync(join(dist, 'fassung.txt'), `${commit} · Stoa ${expo.version} · ${version}\n`);

const adresse = process.env.EXPO_PUBLIC_SUPABASE_URL;
if (adresse) {
  const { host, origin, protocol } = new URL(adresse);
  const regel = readFileSync(join(wurzel, 'firebase.json'), 'utf8')
    .replaceAll('https://*.supabase.co', origin)
    .replaceAll('wss://*.supabase.co', `${protocol === 'https:' ? 'wss' : 'ws'}://${host}`);
  writeFileSync(join(wurzel, 'firebase.auslieferung.json'), regel);
}
console.log(`\nFertig: dist/ (${dateien.length} Dateien, Stand ${version})${adresse ? '' : '\nOhne EXPO_PUBLIC_SUPABASE_URL gebaut — diese Fassung kennt keinen Server.'}`);
