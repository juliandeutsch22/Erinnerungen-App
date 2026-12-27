// sw.js — Offline-Betrieb der Web-App. Erzeugt von scripts/web-bauen.mjs.
const CACHE = 'stoa-__VERSION__';
// eslint-disable-next-line no-undef -- Platzhalter, den der Bau ersetzt
const DATEIEN = __DATEIEN__;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((namen) => Promise.all(namen.filter((n) => n.startsWith('stoa-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Nur die eigenen Dateien. Anfragen an den Assistenten gehen unberührt durch.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate') {
    // Erst das Netz — so kommt eine neue Version beim nächsten Öffnen an.
    // Hängt es (schlechter Empfang), springt nach 3 s der gespeicherte Stand ein.
    e.respondWith(
      (async () => {
        const gespeichert = await caches.match('/');
        try {
          const antwort = await fetch(e.request, gespeichert ? { signal: AbortSignal.timeout(3000) } : undefined);
          return antwort.ok || !gespeichert ? antwort : gespeichert;
        } catch (fehler) {
          if (gespeichert) return gespeichert;
          throw fehler;
        }
      })(),
    );
    return;
  }
  e.respondWith(caches.match(e.request).then((treffer) => treffer ?? fetch(e.request)));
});
