import { h, toast, webUrl } from './dom.js';
import { native, http } from './http.js';
import { toVtt, pick } from './subs.js';
import { label } from './quality.js';
import * as store from './store.js';

const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let current = null;
const forget = () => { try { localStorage.removeItem('nemo.playing'); } catch { /* nada */ } };
// Si la tele se apagó o cerró Nemo a mitad de un vídeo, recupera el último punto que guardó el reproductor.
export function recover() {
  try {
    const p = JSON.parse(localStorage.getItem('nemo.playing')); if (!p || !native?.lastPosition) return;
    const at = JSON.parse(native.lastPosition()); if (at.key === p.key) store.saveProgress(p.key, p.info, at.pos, at.dur);
    forget();
  } catch { forget(); }
}
globalThis.__playerClosed = (pos, dur, error) => {
  const c = current; current = null; if (!c) return;
  store.saveProgress(c.key, c.info, pos, dur);
  forget();
  if (error) toast('No se ha podido reproducir: ' + error);
  c.onclose?.();
};

// media: { url, title, key, info, subtitles, headers, streams, convert, onclose }
export function play(media) {
  if (!webUrl(media.url)) return toast('El enlace no es válido.');
  const p = store.progress(media.key), pos = p && !p.done ? p.pos : 0, subs = pick(media.subtitles || []);
  if (!native?.play) return web(media, pos, subs);
  current = media;
  try { localStorage.setItem('nemo.playing', JSON.stringify({ key: media.key, info: media.info })); } catch { /* sin sitio */ }
  native.play(JSON.stringify({ key: media.key, url: media.url, title: media.title, heading: media.heading || media.title, episode: media.episode || '', series: !!media.series, skips: media.skips || [], quality: media.quality || '', pos, headers: media.headers || {}, subtitles: subs }));
}

function web(media, pos, subs) {
  let hls, url = media.url, closed = false; const blobs = [], back = document.activeElement;
  const video = h('video', { controls: true, autoplay: true, playsinline: true });
  const problem = h('div', { class: 'problem', hidden: true });
  const save = () => store.saveProgress(media.key, media.info, video.currentTime, video.duration);
  const timer = setInterval(save, 10000);
  const close = () => {
    if (closed) return; closed = true;
    save(); clearInterval(timer); clearInterval(ticker); hls?.destroy(); video.removeAttribute('src'); video.load();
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
  const seen = h('span', {}, media.quality || '');
  // Audio y subtítulos: solo aparecen si hay algo que elegir.
  const audio = h('select', { 'aria-label': 'Audio', hidden: true, onchange: e => { const i = +e.target.value; if (hls) hls.audioTrack = i; else [...video.audioTracks].forEach((t, n) => { t.enabled = n === i; }); } });
  const texts = h('select', { 'aria-label': 'Subtítulos', hidden: true, onchange: e => [...video.textTracks].forEach((t, n) => { t.mode = String(n) === e.target.value ? 'showing' : 'disabled'; }) });
  const name = (t, i) => t.label || t.name || (t.language || t.lang ? new Intl.DisplayNames('es', { type: 'language', fallback: 'code' }).of(t.language || t.lang) : 'Pista ' + (i + 1));
  function tracks() {
    if (closed) return;
    const as = hls ? hls.audioTracks : [...(video.audioTracks || [])], on = hls ? hls.audioTrack : as.findIndex(t => t.enabled);
    audio.replaceChildren(...as.map((t, i) => h('option', { value: String(i) }, 'Audio: ' + name(t, i)))); audio.value = String(on); audio.hidden = as.length < 2;
    const ts = [...video.textTracks].map((t, i) => [t, i]).filter(([t]) => ['subtitles', 'captions'].includes(t.kind)), show = ts.find(([t]) => t.mode === 'showing');
    texts.replaceChildren(h('option', { value: '' }, 'Subtítulos: no'), ...ts.map(([t, i]) => h('option', { value: String(i) }, 'Subtítulos: ' + name(t, i)))); texts.value = show ? String(show[1]) : ''; texts.hidden = !ts.length;
  }
  video.addEventListener('loadedmetadata', tracks); video.addEventListener('resize', () => { const l = label(video.videoWidth, video.videoHeight); if (l) seen.textContent = [l, ...(media.quality || '').split(' · ').filter(x => x && !/^(4K|\d+p|SD)$/.test(x))].join(' · '); });
  for (const l of [video.audioTracks, video.textTracks]) for (const e of ['addtrack', 'removetrack', 'change']) l?.addEventListener?.(e, tracks);
  const hm = d => d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const clock = h('div', { class: 'clock' }), skip = h('button', { class: 'skip main', hidden: true, onclick: () => { video.currentTime = +skip.dataset.to; skip.hidden = true; } });
  const jump = media.series && !media.skips?.length ? h('button', { onclick: () => { video.currentTime = Math.min(video.currentTime + 85, video.duration || 1e9); }, 'aria-label': 'Avanzar 1 minuto y 25 segundos' }, 'Avanzar 1:25') : null;
  function tick() {
    const left = (video.duration - video.currentTime) / (video.playbackRate || 1);
    clock.replaceChildren(h('strong', {}, hm(new Date())), isFinite(left) ? h('small', {}, 'Termina a las ' + hm(new Date(Date.now() + left * 1000))) : '');
    const s = (media.skips || []).find(x => video.currentTime >= x.start && video.currentTime < x.end - 1);
    if (s) { skip.textContent = s.label; skip.dataset.to = s.end; } skip.hidden = !s;
  }
  const ticker = setInterval(tick, 500); tick();
  const box = h('div', { class: 'overlay player', role: 'dialog', 'aria-label': media.title },
    h('div', { class: 'ptop' }, h('button', { onclick: close }, 'Cerrar'), h('div', { class: 'now' }, h('strong', {}, media.heading || media.title), h('small', {}, media.episode ? media.episode + '  ·  ' : '', seen)), clock, audio, texts, jump, quality, h('button', { onclick: external }, extLabel)),
    video, skip, problem);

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
      hls = new Hls(); hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, tracks); hls.on(Hls.Events.ERROR, (_, d) => d.fatal && fail()); hls.loadSource(u); hls.attachMedia(video);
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
