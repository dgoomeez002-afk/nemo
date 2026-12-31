// Guarda solo la interfaz. Nunca cachea vídeo, API ni claves.
const CACHE = 'nemo-39';
const SHELL = ['./', 'styles.css', 'app.js', 'compat.js', 'lib/dom.js', 'lib/store.js', 'lib/http.js', 'lib/tmdb.js', 'lib/alldebrid.js',
  'lib/addons.js', 'lib/nav.js', 'lib/player.js', 'lib/engine.js', 'lib/desk.js', 'lib/chapters.js', 'lib/subs.js', 'lib/update.js', 'lib/quality.js', 'lib/available.js', 'lib/skip.js', 'lib/web-media.js', 'lib/cast.js', 'lib/color.js', 'lib/profiles.js', 'lib/backup.js', 'lib/probe.js', 'lib/torrent.js', 'vendor/webtorrent.min.js', 'vendor/WEBTORRENT-LICENSE.txt', 'vendor/hls.min.js', 'vendor/qrcode.js', 'vendor/bricolage.woff2', 'icons/192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const shell = SHELL.map(p => new URL(p, self.registration.scope).href);
  if (e.request.method !== 'GET' || !shell.includes(e.request.url)) return;
  // Red primero, para ver las versiones nuevas; sin red, la copia.
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request)));
});
