// ASCENSÃO OS — Service Worker (UI only)
const CACHE_VERSION = 'ascensao-os-ui-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(CORE_ASSETS);
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k)));
    self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  event.respondWith((async () => {
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return fetch(req);

    const cached = await caches.match(req);
    if (cached) return cached;

    try {
      const res = await fetch(req);
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('text/') || ct.includes('javascript') || ct.includes('json') || ct.includes('css')) {
        const cache = await caches.open(CACHE_VERSION);
        cache.put(req, res.clone());
      }
      return res;
    } catch (err) {
      if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
        const cache = await caches.open(CACHE_VERSION);
        return (await cache.match('./index.html')) || new Response('Offline', { status: 200 });
      }
      throw err;
    }
  })());
});
