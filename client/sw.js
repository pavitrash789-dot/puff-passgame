// Network-first Service Worker for Puff & Pass PWA.
// Always hits the network first so players never play stale cached versions.
// Never caches WebSocket upgrades, API/health checks, digital asset links, or external APK downloads.

const CACHE_NAME = 'puff-pass-static-v1';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept sockets, health, robots, well-known, or APK/download routes
  if (
    url.pathname === '/health' ||
    url.pathname === '/robots.txt' ||
    url.pathname === '/download' ||
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/.well-known/') ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  // Network-first: fetch fresh from server; only fall back to cache if offline
  event.respondWith((async () => {
    try {
      const networkResp = await fetch(req);
      if (networkResp && networkResp.ok && networkResp.type === 'basic') {
        const cache = await caches.open(CACHE_NAME);
        cache.put(req, networkResp.clone()).catch(() => {});
      }
      return networkResp;
    } catch (_err) {
      const cached = await caches.match(req);
      if (cached) return cached;
      if (req.mode === 'navigate') {
        const fallback = await caches.match('/');
        if (fallback) return fallback;
      }
      return new Response('Offline — reconnect to race in Puff & Pass.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
