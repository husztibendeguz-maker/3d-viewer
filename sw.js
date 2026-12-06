/* Service worker: makes the app work offline and keeps it up to date.
   - App files (this site): network first, so every device gets the newest version when online,
     falling back to the cached copy when offline.
   - Libraries from the CDN (versioned, never change): cache first.
   - Android "Share" -> Simple 3D Viewer: the shared file is parked in a cache and the app picks it up. */

const VERSION = 'v3';
const APP_CACHE = `app-${VERSION}`;
const LIB_CACHE = 'libs-v1';
const SHARE_CACHE = 'share-inbox';

const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/main.js',
  'js/i18n.js',
  'js/loaders.js',
  'js/measure.js',
  'js/viewcube.js',
  'js/occt-worker.js',
  'js/occt-big-worker.js',
  'js/face-edges.js',
  'js/assoc.js',
  'js/desktop.js',
  'icons/favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

const scopeUrl = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP_CACHE);
    await cache.addAll(APP_FILES.map((f) => new Request(scopeUrl(f), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('app-') && key !== APP_CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method === 'POST' && url.href === scopeUrl('share')) {
    event.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== 'GET') return;

  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(req));
  } else if (url.hostname === 'cdn.jsdelivr.net') {
    event.respondWith(cacheFirst(req));
  }
});

async function networkFirst(req) {
  const cache = await caches.open(APP_CACHE);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    if (req.mode === 'navigate') {
      const index = await cache.match(scopeUrl('./'));
      if (index) return index;
    }
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(LIB_CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
  return res;
}

async function receiveShare(req) {
  try {
    const form = await req.formData();
    const file = form.getAll('file').find((f) => f && typeof f === 'object' && 'name' in f);
    if (file) {
      const cache = await caches.open(SHARE_CACHE);
      await cache.put(scopeUrl('shared-file'), new Response(file, {
        headers: { 'X-File-Name': encodeURIComponent(file.name || 'shared') },
      }));
    }
  } catch (err) {
    console.error('Share failed', err);
  }
  return Response.redirect(scopeUrl('./?shared=1'), 303);
}
