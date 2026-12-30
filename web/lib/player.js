import { h, toast, webUrl } from './dom.js';
import { native, http } from './http.js';
import { toVtt, pick } from './subs.js';
import * as store from './store.js';

const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let current = null;
globalThis.__playerClosed = (pos, dur, error) => {
  const c = current; current = null; if (!c) return;
  store.saveProgress(c.key, c.info, pos, dur);
  if (error) toast('No se ha podido reproducir: ' + error);
  c.onclose?.();
};

// media: { url, title, key, info, subtitles, headers, streams, convert, onclose }
export function play(media) {
  if (!webUrl(media.url)) return toast('El enlace no es válido.');
  const p = store.progress(media.key), pos = p && !p.done ? p.pos : 0, subs = pick(media.subtitles || []);
  if (!native?.play) return web(media, pos, subs);
  current = media;
  native.play(JSON.stringify({ url: media.url, title: media.title, pos, headers: media.headers || {}, subtitles: subs }));
}

function web(media, pos, subs) {
  let hls, url = media.url, closed = false; const blobs = [], back = document.activeElement;
  const video = h('video', { controls: true, autoplay: true, playsinline: true });
  const problem = h('div', { class: 'problem', hidden: true });
  const save = () => store.saveProgress(media.key, media.info, video.currentTime, video.duration);
  const timer = setInterval(save, 10000);
  const close = () => {
    if (closed) return; closed = true;
    save(); clearInterval(timer); hls?.destroy(); video.removeAttribute('src'); video.load();
    blobs.forEach(b => URL.revokeObjectURL(b)); box.remove(); back?.focus?.(); media.onclose?.();
  };
  const m3u = async () => {
    if (native?.open) { const e = await native.open(url, media.title); if (e) toast('No hay otro reproductor instalado. Prueba con VLC.'); return; }
    const u = URL.createObjectURL(new Blob([`#EXTM3U\n#EXTINF:-1,${media.title.replace(/[\r\n]/g, ' ')}\n${url}\n`], { type: 'audio/x-mpegurl' }));
    h('a', { href: u, download: 'nemo.m3u' }).click(); setTimeout(() => URL.revokeObjectURL(u), 1e4);
  };
  const external = () => iOS ? location.assign('vlc-x-callback://x-callback-url/stream?url=' + encodeURIComponent(url)) : m3u();
  const extLabel = iOS ? 'Abrir en VLC' : 'Abrir en otro reproductor';
  const copy = () => navigator.clipboard.writeText(url).then(() => toast('Enlace copiado.'), () => toast('No se ha podido copiar.'));
  const quality = media.streams?.length && media.convert ? h('select', { 'aria-label': 'Versión', onchange: async e => {
    try { const v = e.target.value, at = video.currentTime; const u = v ? await media.convert(v) : media.url; if (!closed) load(u, at || pos); } catch (x) { toast(x.message); }
  } }, h('option', { value: '' }, 'Original'), media.streams.map(s => h('option', { value: s.id }, `${s.name || s.quality || s.id}${s.ext ? ' · ' + s.ext : ''}`))) : null;
  const box = h('div', { class: 'overlay player', role: 'dialog', 'aria-label': media.title },
    h('div', { class: 'ptop' }, h('button', { onclick: close }, 'Cerrar'), h('strong', {}, media.title), quality, h('button', { onclick: external }, extLabel)),
    video, problem);

  function fail() {
    if (closed) return;
    problem.replaceChildren(h('h2', {}, 'Este navegador no puede con el vídeo'),
      h('p', {}, 'Suele pasar con archivos MKV o audio DTS y Dolby. ' + (quality ? 'Prueba otra versión arriba o ábrelo en VLC.' : 'Ábrelo en VLC, que sí los admite.')),
      h('div', { class: 'actions' }, h('button', { class: 'main', onclick: external }, extLabel), navigator.clipboard && h('button', { onclick: copy }, 'Copiar enlace')));
    problem.hidden = false; problem.querySelector('button').focus();
  }
  function load(u, at) {
    url = u; problem.hidden = true; hls?.destroy(); hls = null;
    video.addEventListener('loadedmetadata', () => { if (at > 5) video.currentTime = at; }, { once: true });
    if (/\.m3u8(\?|$)/i.test(u) && globalThis.Hls?.isSupported()) {
      video.removeAttribute('src');
      hls = new Hls(); hls.on(Hls.Events.ERROR, (_, d) => d.fatal && fail()); hls.loadSource(u); hls.attachMedia(video);
    } else video.src = u;
    video.play().catch(() => {});
  }
  video.addEventListener('error', () => { if (video.getAttribute('src')) fail(); });
  video.addEventListener('ended', close);
  box.close = close;
  document.body.append(box); box.querySelector('button').focus();
  load(url, pos);
  subs.forEach(async (s, i) => {
    try {
      const text = toVtt((await http(s.url)).text); if (closed) return;
      const b = URL.createObjectURL(new Blob([text], { type: 'text/vtt' })); blobs.push(b);
      video.append(h('track', { kind: 'subtitles', src: b, srclang: s.lang, label: (s.lang === 'es' ? 'Español' : s.lang) + (i ? ' ' + (i + 1) : '') }));
    } catch { /* subtítulo caído: se ignora */ }
  });
}
export const closePlayer = () => { const o = document.querySelector('.player'); o?.close(); return !!o; };
