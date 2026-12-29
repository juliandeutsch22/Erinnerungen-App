// caldav-nachbau.mjs — so viel von Apples Kalender-Server, wie Stoa braucht, für
// die Proben. Er verhält sich wie iCloud, wo es darauf ankommt: Anmeldung nur mit
// Kopfzeile, relative und absolute Adressen, Namensräume mit eigenem Kürzel,
// Erinnerungslisten zwischen den Kalendern, Fassungen (ETag) und 412.
//
//   node scripts/caldav-nachbau.mjs   (Port 8099, dort sucht der Emulator)
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export const PORT = 8099;
const HEIM = '/42/calendars/';
const maskiert = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function nachbau({ benutzer = 'ich@icloud.example', kennwort = 'abcdefghijklmnop' } = {}) {
  const welt = {
    benutzer,
    kennwort,
    dateien: new Map(),
    marken: new Map(),
    protokoll: [],
    /** Statuszahl, mit der alles beantwortet wird (Störung bei Apple). */
    stoerung: null,
    /** Launen, die Kalender-Server haben: die Suche findet nichts, das Paket kommt
     *  ohne Inhalt. Beides darf die App nicht für „leer“ halten. */
    sucheLeer: false,
    paketLeer: false,
    /** Google-Kalender, Pfad → Datei. Wie dort trägt jeder Abruf eine neue Uhrzeit. */
    google: new Map(),
    nr: 0,
    setze(pfad, ics) {
      welt.nr += 1;
      welt.dateien.set(pfad, { ics, etag: `"e-${welt.nr}"` });
      welt.beruehrt(pfad);
    },
    loesche(pfad) {
      welt.dateien.delete(pfad);
      welt.beruehrt(pfad);
    },
    beruehrt(pfad) {
      const k = pfad.slice(0, pfad.lastIndexOf('/') + 1);
      welt.marken.set(k, (welt.marken.get(k) ?? 0) + 1);
    },
  };
  const kalender = [
    { pfad: `${HEIM}arbeit/`, name: 'Arbeit & Büro', farbe: '#FF2968FF', arten: '<cal:calendar/>', sorte: 'VEVENT', rechte: 'write' },
    { pfad: `${HEIM}home/`, name: 'Privat', farbe: '#1BADF8FF', arten: '<cal:calendar/>', sorte: 'VEVENT', rechte: 'write' },
    { pfad: `${HEIM}geteilt/`, name: 'Verein', farbe: '#63DA38FF', arten: '<cal:calendar/><cs:shared xmlns:cs="http://calendarserver.org/ns/"/>', sorte: 'VEVENT', rechte: 'read' },
    { pfad: `${HEIM}liste/`, name: 'Erinnerungen', farbe: '#CC73E1FF', arten: '<cal:calendar/>', sorte: 'VTODO', rechte: 'write' },
    { pfad: `${HEIM}inbox/`, name: '', farbe: '', arten: '<cal:schedule-inbox/>', sorte: 'VEVENT', rechte: 'write' },
  ];
  const teil = (href, props) => `<response><href>${maskiert(href)}</href><propstat><prop>${props}</prop><status>HTTP/1.1 200 OK</status></propstat><propstat><prop><gibtsnicht/></prop><status>HTTP/1.1 404 Not Found</status></propstat></response>`;
  const viele = (teile) => `<?xml version="1.0" encoding="UTF-8"?><multistatus xmlns="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav">${teile.join('')}</multistatus>`;

  const dienst = createServer(async (req, res) => {
    let rumpf = '';
    for await (const s of req) rumpf += s;
    const pfad = req.url;
    welt.protokoll.push(`${req.method} ${pfad}`);
    const antworte = (status, text = '', kopf = {}) => res.writeHead(status, { 'Content-Type': 'text/xml; charset=UTF-8', ...kopf }).end(text);
    if (welt.stoerung) return antworte(welt.stoerung);
    if (pfad.startsWith('/calendar/ical/')) {
      const ics = welt.google.get(pfad);
      if (!ics) return antworte(404, '<html lang="en"><title>Error 404 (Not Found)!!1</title>', { 'Content-Type': 'text/html' });
      welt.abruf = (welt.abruf ?? 0) + 1;
      return antworte(200, ics.replaceAll('@ABRUF@', `20261229T${String(welt.abruf).padStart(6, '0')}Z`), { 'Content-Type': 'text/calendar; charset=UTF-8' });
    }
    if (req.headers.authorization !== `Basic ${Buffer.from(`${welt.benutzer}:${welt.kennwort}`).toString('base64')}`) return antworte(401, '', { 'WWW-Authenticate': 'Basic realm="MMCalDav"' });
    const da = welt.dateien.get(pfad);

    if (req.method === 'PROPFIND' && pfad === '/') return antworte(207, viele([teil('/', '<current-user-principal><href>/42/principal</href></current-user-principal>')]));
    if (req.method === 'PROPFIND' && pfad === '/42/principal') return antworte(301, '', { Location: '/42/principal/' });
    if (req.method === 'PROPFIND' && pfad === '/42/principal/') return antworte(207, viele([teil(pfad, `<cal:calendar-home-set><href>http://127.0.0.1:${PORT}${HEIM}</href></cal:calendar-home-set>`)]));
    if (req.method === 'PROPFIND' && pfad === HEIM) {
      return antworte(207, viele([
        teil(HEIM, '<resourcetype><collection/></resourcetype>'),
        ...kalender.map((k) => teil(k.pfad, `<resourcetype><collection/>${k.arten}</resourcetype><displayname>${maskiert(k.name)}</displayname><calendar-color xmlns="http://apple.com/ns/ical/">${k.farbe}</calendar-color><getctag xmlns="http://calendarserver.org/ns/">m-${welt.marken.get(k.pfad) ?? 0}</getctag><cal:supported-calendar-component-set><cal:comp name="${k.sorte}"/></cal:supported-calendar-component-set><current-user-privilege-set><privilege><read/></privilege>${k.rechte === 'write' ? '<privilege><write/></privilege>' : ''}</current-user-privilege-set>`)),
      ]));
    }
    // Wie bei Apple steht der Kalender selbst mit in der Liste.
    const inhalt = (leer) => viele([teil(pfad, ''), ...(leer ? [] : [...welt.dateien]).filter(([p]) => p.startsWith(pfad)).map(([p, x]) => teil(p, `<getetag>${x.etag}</getetag>`))]);
    if (req.method === 'PROPFIND' && kalender.some((k) => k.pfad === pfad)) return antworte(207, inhalt(false));
    if (req.method === 'REPORT' && rumpf.includes('calendar-query')) return antworte(207, inhalt(welt.sucheLeer));
    if (req.method === 'GET') return da ? antworte(200, da.ics, { ETag: da.etag, 'Content-Type': 'text/calendar' }) : antworte(404);
    if (req.method === 'REPORT') {
      const gefragt = [...rumpf.matchAll(/<D:href>([^<]*)<\/D:href>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
      return antworte(207, viele(gefragt.map((p) => {
        const x = welt.dateien.get(p);
        if (x && welt.paketLeer) return `<response><href>${p}</href><propstat><prop><cal:calendar-data/></prop><status>HTTP/1.1 404 Not Found</status></propstat></response>`;
        return x ? teil(p, `<getetag>${x.etag}</getetag><cal:calendar-data><![CDATA[${x.ics}]]></cal:calendar-data>`) : `<response><href>${p}</href><status>HTTP/1.1 404 Not Found</status></response>`;
      })));
    }
    const passt = req.headers['if-none-match'] === '*' ? !da : !req.headers['if-match'] || req.headers['if-match'] === da?.etag;
    if (req.method === 'PUT') {
      if (!passt) return antworte(412);
      if (pfad.startsWith(`${HEIM}geteilt/`) || !rumpf.startsWith('BEGIN:VCALENDAR')) return antworte(403);
      // Wie Apple: gespeichert wird nicht Zeichen für Zeichen, was kam.
      welt.setze(pfad, rumpf.replace(/PRODID:.*/, 'PRODID:-//Nachbau//DE'));
      return antworte(da ? 204 : 201);
    }
    if (req.method === 'DELETE') {
      if (!da) return antworte(404);
      if (!passt) return antworte(412);
      welt.loesche(pfad);
      return antworte(204);
    }
    return antworte(405);
  });
  return { welt, HEIM, starten: () => new Promise((r) => dienst.listen(PORT, '127.0.0.1', r)), stoppen: () => new Promise((r) => dienst.close(r)) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await nachbau().starten();
  console.log(`CalDAV-Nachbau auf ${PORT}`);
}
