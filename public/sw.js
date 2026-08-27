/*
 * DinGelSchwinG Service Worker (Offline-Fähigkeit – Roadmap-Punkt 4)
 *
 * Strategie:
 *  - App-Shell (Navigations-Requests): network-first, Fallback auf Cache
 *    → App bleibt bei Verbindungsabbruch bedienbar
 *  - Statische Assets (/assets/*, same-origin): cache-first mit Update im
 *    Hintergrund (stale-while-revalidate)
 *  - Alles andere (API u. ä.): wird nicht angefasst, läuft direkt ins Netz
 *
 * WICHTIG: CACHE_VERSION erhöhen, wenn sich das precache-Verhalten ändert.
 */
const CACHE_VERSION = 'dingelschwing-v4';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        cache.addAll([
          './',
          'index.html',
          'manifest.webmanifest',
          'icons/icon-192.png',
          'icons/icon-512.png',
          'icons/icon-maskable-512.png',
          'icons/apple-touch-icon.png',
        ]),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('dingelschwing-') && !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations-Request (App-Shell): network-first mit Cache-Fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put('index.html', copy));
          return response;
        })
        .catch(() =>
          caches.match('index.html', { cacheName: SHELL_CACHE }).then(
            (cached) => cached || Response.error(),
          ),
        ),
    );
    return;
  }

  // Statische Assets: cache-first + Hintergrund-Update
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const networkFetch = fetch(request)
            .then((response) => {
              if (response.ok) cache.put(request, response.clone());
              return response;
            })
            .catch(() => cached || Response.error());
          return cached || networkFetch;
        }),
      ),
    );
  }
});

/*
 * Web Periodic Background Synchronization (Spezifikation: übersehene
 * Aspekte, Punkt 2). Der Browser entscheidet über das tatsächliche
 * Intervall; der Handler aktualisiert den App-Shell-Cache, damit die
 * Offline-Fähigkeit erhalten bleibt – ohne externe Datenquellen
 * (100 % lokal, keine Cloud).
 */
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'p3dkart-shell-sync') {
    event.waitUntil(
      caches
        .open(SHELL_CACHE)
        .then((cache) =>
          fetch('index.html', { cache: 'no-store' })
            .then((response) => {
              if (response.ok) cache.put('index.html', response);
            })
            .catch(() => {
              /* offline: nichts zu tun */
            }),
        ),
    );
  }
});

/*
 * RollerGuard Pro – Push-Benachrichtigungen (real).
 * Zeigt eingehende Push-Payloads als System-Benachrichtigung; ohne
 * Payload wird keine Benachrichtigung erfunden.
 */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'RollerGuard Pro', body: event.data.text() };
  }
  const title = payload.title || 'RollerGuard Pro';
  const options = {
    body: payload.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    vibrate: [200, 100, 200],
    data: payload.data || {},
    tag: payload.tag || `rollerguard-${Date.now()}`,
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

/* Klick auf Benachrichtigung: App öffnen. */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('./'));
});

/* RollerGuard Agent-Sync: Shell-Cache für Offline-Fähigkeit auffrischen. */
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'rollerguard-agent-sync') {
    event.waitUntil(
      caches
        .open(SHELL_CACHE)
        .then((cache) =>
          fetch('index.html', { cache: 'no-store' })
            .then((response) => {
              if (response.ok) cache.put('index.html', response);
            })
            .catch(() => {}),
        ),
    );
  }
});
