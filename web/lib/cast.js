// Enviar un vídeo a otra pantalla de la red: teles con Nemo abierto, Chromecast y aparatos con DLNA. El móvil queda de mando.
// La búsqueda y la conexión las hace la app de Android; una web no puede mirar qué hay en la red.
import { h, icon, toast } from './dom.js';
import { native } from './http.js';
import { track } from './engine.js';
import { label } from './quality.js';

export const canCast = () => !!native?.castFind;
let onList = null, onState = null, session = null, bar = null, last = null;
globalThis.__castList = l => onList?.(l);
globalThis.__castState = s => { last = { ...last, ...s, error: s.error, stopped: s.stopped, ended: s.ended }; onState?.(s); drawBar(); };
const TYPES = { mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo', ts: 'video/mp2t', m2ts: 'video/mp2t', mov: 'video/quicktime', m3u8: 'application/x-mpegurl' };
export function mime(url, hint = '') { let p = ''; try { p = decodeURIComponent(new URL(url).pathname); } catch { /* sin nombre */ } const e = /\.([a-z0-9]{2,5})$/i.exec(p)?.[1]?.toLowerCase(); return TYPES[e] || (e === 'mp4' || e === 'm4v' ? 'video/mp4' : /\bmkv\b/i.test(hint) ? TYPES.mkv : 'video/mp4'); }

// Lista de aparatos, que se va llenando mientras está abierta. pick(aparato) al elegir uno.
export function devices(pick, extra) {
  const list = h('div', { class: 'acts', 'aria-live': 'polite' }), hint = h('p', { class: 'fine' }, 'Buscando en tu wifi…'), t = setTimeout(() => { if (!list.children.length) hint.textContent = 'No aparece ningún aparato. Comprueba que esté encendido y en la misma wifi que el móvil. En una tele con Nemo, deja Nemo abierto.'; }, 9000);
  const box = h('div', { class: 'overlay sheet pop castpop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Enviar a', onclick: e => { if (e.target === box) shut(); } },
    h('div', {}, h('h2', {}, 'Ver en otra pantalla'), hint, list, extra ? h('button', { onclick: () => { shut(); extra[1](); } }, extra[0]) : null, h('button', { onclick: () => shut() }, 'Cancelar')));
  function shut() { clearTimeout(t); onList = null; native.castStop(); box.remove(); }
  onList = l => { hint.hidden = l.length > 0; list.replaceChildren(...l.map(d => h('button', { onclick: () => { shut(); pick(d); } }, icon('cast'), h('span', {}, h('strong', {}, d.name), h('small', {}, d.kind === 'Nemo' ? 'Nemo en la tele: admite todos los formatos' : d.kind))))); };
  box.back = shut; document.body.append(box); native.castFind(); box.querySelector('button:last-of-type').focus({ preventScroll: true });
}
// Lo que recibe el aparato. Otra tele con Nemo recibe además lo necesario para su propio reproductor.
const pack = (m, url, pos, headers) => ({ url, pos, headers, mime: mime(url, m.title + ' ' + (m.quality || '')), title: m.title, image: m.info?.poster || m.info?.thumb || '', heading: m.heading, episode: m.episode, logo: m.logo, overview: m.overview, key: m.key, info: m.info, quality: m.quality, vid: m.vid, series: m.series, subtitles: (m.subtitles || []).slice(0, 60) });
export function castEngine(on, device, media, attached) {
  let dead = false;
  onState = s => { if (dead) return; on({ w: 0, h: 0, codec: '', hdr: '', ...s, res: s.w ? label(s.w, s.h) : '', audio: (s.audio || []).map(track), text: (s.text || []).map(track) }); };
  const cmd = (n, a = 0, b = 0) => native.castCmd(n, a, b);
  return {
    load(url, pos, headers) { if (attached) { attached = false; if (last) onState(last); return; } last = null; session = { device, media }; native.castPlay(device.id, JSON.stringify(pack(media, url, pos, headers))); },
    play: () => cmd('play'), pause: () => cmd('pause'), seek: t => cmd('seek', t), speed: x => cmd('speed', x), fit() {}, audio: t => cmd('audio', t.g, t.t), text: t => t ? cmd('text', t.g, t.t) : cmd('text', -1),
    destroy(keep) { dead = true; onState = null; if (!keep) { cmd('stop'); session = null; } },
  };
}
// Al salir del reproductor el vídeo sigue en la tele: queda una barra para pausar, volver al mando o parar.
export const casting = () => session;
export function showBar(open) { if (!session || bar) return; bar = h('div', { class: 'castbar', role: 'region', 'aria-label': 'Viendo en ' + session.device.name }); bar.open = open; document.body.append(bar); drawBar(); }
export function hideBar() { bar?.remove(); bar = null; }
export function stopCast() { if (!session) return; native.castCmd('stop', 0, 0); session = null; hideBar(); }
function drawBar() {
  if (!bar) return; if (!session || last?.ended || last?.stopped || last?.error) { if (last?.error) toast(last.error); session = null; return hideBar(); }
  const k = String(!!last?.playing); if (bar.dataset.k === k) return; bar.dataset.k = k;
  bar.replaceChildren(h('button', { class: 'castname', onclick: () => { const s = session, f = bar.open; hideBar(); f(s); } }, icon('cast'), h('span', {}, h('strong', {}, session.media.heading || session.media.title), h('small', {}, 'En ' + session.device.name))),
    h('button', { class: 'round', 'aria-label': last?.playing ? 'Pausar' : 'Reproducir', onclick: () => native.castCmd(last?.playing ? 'pause' : 'play', 0, 0) }, icon(last?.playing ? 'pause' : 'play')), h('button', { class: 'round', 'aria-label': 'Parar', onclick: stopCast }, icon('close')));
}
