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
  // Nur die eigenen Dateien. Supabase und der Assistent gehen unberührt durch.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (e.request.mode === 'navigate') {
    // Erst das Netz — so kommt eine neue Version beim nächsten Öffnen an.
    // Hängt es (schlechter Empfang), springt nach 3 s der gespeicherte Stand ein.
    e.respondWith(
      (async () => {
        const gespeichert = await caches.match('/');
        const netz = fetch(e.request);
        if (!gespeichert) return netz;
        return Promise.race([
          netz.then((antwort) => (antwort.ok ? antwort : gespeichert)).catch(() => gespeichert),
          new Promise((fertig) => setTimeout(() => fertig(gespeichert), 3000)),
        ]);
      })(),
    );
    return;
  }
  e.respondWith(caches.match(e.request).then((treffer) => treffer ?? fetch(e.request)));
});

// Der Server meldet sich — auch wenn Stoa zu ist.
self.addEventListener('push', (e) => {
  const m = e.data?.json() ?? {};
  const actions = m.taskId ? [{ action: 'done', title: 'Erledigt' }, { action: 'snooze', title: '+1 Std' }] : [];
  e.waitUntil(
    self.registration.showNotification(m.title ?? 'Stoa', {
      body: m.body,
      tag: m.tag,
      icon: '/icons/icon-192.png',
      lang: 'de',
      data: { url: m.url, taskId: m.taskId },
      actions,
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { url = '/heute', taskId } = e.notification.data ?? {};
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (fenster) => {
      if (fenster.length > 0) {
        const f = fenster.find((x) => x.focused) ?? fenster[0];
        f.postMessage({ stoa: 'mitteilung', action: e.action, taskId, url });
        // „Erledigt" und „+1 Std" holen nichts nach vorn — das ist ihr Sinn.
        if (!e.action) await f.focus();
        return;
      }
      const ziel = e.action ? `/heute?mitteilung=${e.action}&task=${encodeURIComponent(taskId ?? '')}` : url;
      await self.clients.openWindow(ziel);
    }),
  );
});
