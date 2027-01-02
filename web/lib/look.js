// Apariencia: lo elegido en Ajustes se pasa a la página como atributos y variables, y los estilos hacen el resto.
import { h, webUrl } from './dom.js';
import { pref } from './store.js';

export const LOOKS = [['nemo', 'Nemo'], ['oled', 'OLED'], ['cristal', 'Cristal'], ['clasico', 'Clásico']];
export const WIDTHS = [[.7, 'Compacto'], [.8, 'Denso'], [.9, 'Estándar'], [1, 'Equilibrado'], [1.15, 'Cómodo'], [1.32, 'Grande']];
export const RADII = [[0, 'Recto'], [6, 'Sutil'], [10, 'Clásico'], [16, 'Redondeado'], [26, 'Cápsula']];
export const FONDOS = [['normal', 'Normal', 'La imagen, sin nada más.'], ['cine', 'Cinematográfico', 'La imagen, difuminada detrás de toda la página.'], ['color', 'Color dominante', 'La página toma el color principal de la imagen.']];
// En un móvil, lo normal es carátulas verticales y sin texto debajo: el cartel ya lleva el título. Se puede cambiar en Ajustes.
export const phone = () => !document.documentElement.classList.contains('tv') && (innerWidth < 600 || (innerHeight < 600 && matchMedia('(pointer:coarse)').matches));
export const tall = () => { const v = pref('card.shape', 'tema'); return v === 'vertical' || (v === 'tema' && (phone() || pref('look', 'nemo') === 'clasico')); };
export const labels = () => pref('card.labels', !(phone() && tall()));
export const side = () => pref('bar.pos', 'arriba') === 'lado';

export function look() {
  const d = document.documentElement, s = d.style;
  d.dataset.look = pref('look', 'nemo'); d.dataset.bar = side() ? 'lado' : 'arriba'; d.dataset.barstyle = pref('bar.style', 'abierta');
  d.dataset.depth = pref('card.depth', false) ? 'si' : 'no'; d.dataset.labels = labels() ? 'si' : 'no'; d.dataset.fav = pref('card.fav', true) ? 'si' : 'no';
  d.dataset.hero = pref('hero.size', '');
  s.setProperty('--cw', pref('card.w', 1)); s.setProperty('--cr', pref('card.r', 16) + 'px'); s.setProperty('--sub', pref('sub.size', 1)); d.dataset.sub = pref('sub.back', false) ? 'fondo' : '';
}

// ---------- fondo de la página según la imagen ----------
const wash = document.getElementById('wash'), shades = new Map(); let now = '';
// Color principal: la media de los puntos con más color de una copia muy pequeña. Si el servidor no deja leer la imagen, no hay color.
export function shade(src) {
  if (!shades.has(src)) shades.set(src, new Promise(ok => {
    const i = new Image(); i.crossOrigin = 'anonymous'; i.onerror = () => ok(null);
    i.onload = () => { try {
      const c = h('canvas', { width: 24, height: 14 }), g = c.getContext('2d'); g.drawImage(i, 0, 0, 24, 14); const p = g.getImageData(0, 0, 24, 14).data; let r = 0, v = 0, b = 0, n = 0;
      for (let k = 0; k < p.length; k += 4) { const hi = Math.max(p[k], p[k + 1], p[k + 2]), w = (hi - Math.min(p[k], p[k + 1], p[k + 2])) * (hi > 40 ? 1 : .2) + 1; r += p[k] * w; v += p[k + 1] * w; b += p[k + 2] * w; n += w; }
      const top = Math.max(r, v, b) / n || 1, z = Math.min(1, 105 / top); ok([r, v, b].map(x => Math.round(x / n * z)).join(',')); // que nunca aclare tanto como para no leerse el texto
    } catch { ok(null); } };
    i.src = small(src);
  }));
  return shades.get(src);
}
const small = src => src.replace(/(image\.tmdb\.org\/t\/p\/)w\d+/, '$1w300');
export async function paper(src, mode) {
  if (!webUrl(src) || mode === 'normal') src = '';
  const k = src && mode + src; if (k === now) return; now = k;
  if (!src) { wash.className = ''; return; }
  if (mode === 'color') { const c = await shade(src); if (now !== k) return; if (!c) { wash.className = ''; return; } wash.style.setProperty('--tint', c); wash.style.backgroundImage = ''; }
  else wash.style.backgroundImage = `url("${encodeURI(decodeURI(small(src)))}")`;
  wash.className = 'on ' + mode;
}

// ---------- tráileres de YouTube, dentro de Nemo ----------
// Solo se enseña cuando de verdad empieza: si YouTube no deja verlo aquí, se queda la imagen.
export function trailer(key, { sound = false, from = 0, loop = true, bare = true, onplay, onend } = {}) {
  const q = new URLSearchParams({ autoplay: 1, mute: sound ? 0 : 1, controls: bare ? 0 : 1, playsinline: 1, rel: 0, enablejsapi: 1, iv_load_policy: 3, ...(from ? { start: from } : {}), ...(loop ? { loop: 1, playlist: key } : {}), ...(/^https?:/.test(location.origin) ? { origin: location.origin } : {}) });
  const f = h('iframe', { class: 'yt' + (bare ? ' bare' : ''), src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(key)}?${q}`, title: 'Tráiler', allow: 'autoplay; encrypted-media; fullscreen', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', tabindex: bare ? '-1' : null });
  const hear = e => {
    if (!f.isConnected) return removeEventListener('message', hear); if (e.source !== f.contentWindow) return;
    let m; try { m = JSON.parse(e.data); } catch { return; } const st = m.info?.playerState ?? (m.event === 'onStateChange' ? m.info : null);
    if (st === 1) { f.classList.add('on'); onplay?.(); } else if (st === 0 && !loop) onend?.();
  };
  addEventListener('message', hear); f.addEventListener('load', () => { let n = 0; const t = setInterval(() => { if (!f.isConnected || f.classList.contains('on') || ++n > 20) return clearInterval(t); f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); }, 300); });
  return f;
}
