// web-bauen.mjs — baut die Web-App fertig zum Hochladen: `npm run build:web`.
//
//  1. expo export → dist/
//  2. dist/sw.js mit der Liste genau dieser Dateien (Offline-Betrieb)
//  3. stoa-web.zip — der INHALT gehört in den Hauptordner der Subdomain
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const wurzel = fileURLToPath(new URL('..', import.meta.url));
const dist = join(wurzel, 'dist');
const zip = join(wurzel, 'stoa-web.zip');

execFileSync('npx', ['expo', 'export', '--platform', 'web', '--clear'], { cwd: wurzel, stdio: 'inherit', shell: process.platform === 'win32' });

const dateien = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative(dist, join(e.parentPath, e.name)).split(sep).join('/'))
  // Die .htaccess liefert der Server nie aus; sw.js verwaltet sich selbst.
  .filter((f) => f !== '.htaccess' && f !== 'sw.js' && f !== 'metadata.json')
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

if (existsSync(zip)) rmSync(zip);
try {
  execFileSync('zip', ['-qr', '-X', zip, '.'], { cwd: dist });
  console.log(`\nFertig: ${relative(wurzel, zip)} (${dateien.length} Dateien, Stand ${version})`);
} catch {
  console.log(`\nFertig: dist/ (Stand ${version}). „zip" fehlt hier — den Inhalt von dist/ hochladen, samt .htaccess.`);
}
