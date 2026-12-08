// Offline support: the app shell is cached on install and served cache-first.
// Weather responses are cached by the app itself (localStorage), not here.
const VERSION = 'harvestday-v10';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/engine.js', 'js/data.js', 'js/store.js', 'js/learn.js', 'js/locate.js', 'js/simulate.js',
  'manifest.webmanifest', 'icons/icon.svg', 'fonts/outfit-latin-300-normal.woff2', 'fonts/outfit-latin-400-normal.woff2', 'fonts/outfit-latin-500-normal.woff2', 'fonts/outfit-latin-600-normal.woff2', 'js/scene.js', 'js/version.js', 'js/credits.js', 'js/idb.js', 'js/officer.js', 'js/officer-ui.js', 'js/photos.js', 'js/photowalk.js', 'js/camera.js', 'js/seedscan.js', 'js/varieties-gh.js', 'js/places-gh.js', 'js/crops.js', 'js/board.js', 'js/farm-ui.js', 'js/dash.js', 'js/dash-ui.js', 'js/guide.js', 'js/guide-ui.js', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // weather APIs go straight to the network
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => {
      const net = fetch(e.request).then((res) => {
        if (res.ok) caches.open(VERSION).then((c) => c.put(e.request, res.clone()));
        return res;
      }).catch(() => hit);
      return hit || net; // serve cached shell instantly, refresh it in the background
    })
  );
});
