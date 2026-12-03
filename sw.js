/* Offline support: cache the app shell, network-first for app files, cache map tiles as visited. */
const VERSION = 'v12';
const SHELL = [
  './', 'index.html', 'css/styles.css', 'manifest.webmanifest',
  'js/config.js', 'js/i18n.js', 'js/data.js', 'js/geo.js', 'js/routing.js', 'js/app.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/markercluster/leaflet.markercluster.js', 'vendor/markercluster/MarkerCluster.css',
  'icons/icon.svg', 'icons/icon-192.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open('shell-' + VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => !k.endsWith(VERSION)).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);

  // Map tiles: cache-first, capped at ~800 tiles.
  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    e.respondWith(caches.open('tiles-' + VERSION).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) {
        c.put(e.request, res.clone());
        c.keys().then(k => { if (k.length > 800) c.delete(k[0]); });
      }
      return res;
    }));
    return;
  }

  // Routing / geocoding / other origins: straight to network.
  if (url.origin !== location.origin) return;

  // Same-origin: network-first so updates land quickly, cache fallback offline.
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open('shell-' + VERSION).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
