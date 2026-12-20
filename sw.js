// Caches the whole app so it opens offline. VERSION is a hash of the files: run `npm run stamp` before every deploy.
const VERSION = '3048c355af';
const PREFIX = 'world-of-workouts-', CACHE = PREFIX + VERSION;
const FILES = ['./', 'app.css', 'js/app.js', 'js/core.js', 'js/net.js', 'js/store.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/cinzel-latin-600-normal.woff2', 'fonts/cinzel-latin-800-normal.woff2',
  'fonts/alegreya-sans-latin-400-normal.woff2', 'fonts/alegreya-sans-latin-500-normal.woff2',
  'fonts/alegreya-sans-latin-700-normal.woff2', 'fonts/alegreya-sans-latin-800-normal.woff2'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = e.request.mode === 'navigate' ? await c.match('./') : await c.match(e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
