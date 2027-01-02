// Guarda solo la interfaz. Nunca cachea vídeo, API ni claves.
const CACHE = 'nemo-87';
const SHELL = ['./', 'styles.css', 'app.js', 'boton.js', 'compat.js', 'lib/dom.js', 'lib/store.js', 'lib/http.js', 'lib/tmdb.js', 'lib/alldebrid.js',
  'lib/addons.js', 'lib/nav.js', 'lib/player.js', 'lib/engine.js', 'lib/desk.js', 'lib/chapters.js', 'lib/subs.js', 'lib/update.js', 'lib/quality.js', 'lib/mine.js', 'lib/available.js', 'lib/skip.js', 'lib/web-media.js', 'lib/cast.js', 'lib/look.js', 'lib/trakt.js', 'lib/sync.js', 'lib/synclists.js', 'lib/enlace.js', 'lib/pad.js', 'lib/color.js', 'lib/profiles.js', 'lib/backup.js', 'lib/probe.js', 'vendor/hls.min.js', 'vendor/qrcode.js', 'vendor/bricolage.woff2', 'icons/192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const shell = SHELL.map(p => new URL(p, self.registration.scope).href);
  const url = e.request.url.replace(/#.*/, ''); // sin lo de detrás de la almohadilla, para que valga desde cualquier pantalla
  if (e.request.method !== 'GET' || !shell.includes(url)) return;
  // Red primero, preguntando siempre si hay algo nuevo; sin red, la copia. GitHub deja guardar los archivos 10 minutos:
  // aquí se quita ese permiso, para que al publicar una versión salga en la siguiente visita.
  e.respondWith(fetch(url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => {
    if (!r.ok) return r; const headers = new Headers(r.headers); headers.set('Cache-Control', 'no-cache'); headers.delete('Content-Encoding'); headers.delete('Content-Length');
    const fresh = new Response(r.body, { status: 200, headers }), copy = fresh.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(url, copy))); return fresh;
  }).catch(() => caches.match(url)));
});
