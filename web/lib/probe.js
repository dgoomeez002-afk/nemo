// Qué puede abrir este navegador: por el texto de la fuente, antes de abrirla.
import { native } from './http.js';
import { kids, vint, uint } from './chapters.js';

const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || (/Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent));
let hevc = null;
const canHevc = () => hevc = hevc ?? !!document.createElement('video').canPlayType('video/mp4; codecs="hvc1.2.4.L153.B0"');
// 0: debería ir bien o no se sabe. 1: puede salir sin sonido. 2: puede no abrirse. En la tele decide su reproductor.
export function fit(s, where = { tv: !!(native?.load || native?.media), apple: apple(), hevc: canHevc() }) {
  if (where.tv) return 0;
  let path = ''; try { path = decodeURIComponent(new URL(s.url).pathname); } catch { /* sin nombre */ }
  const t = [s.name, s.description, s.title, s.behaviorHints?.filename, path].filter(Boolean).join(' '), has = r => r.test(t), mp4 = has(/\.(mp4|m4v|mov|m3u8)\b/i);
  if (where.apple && !mp4 && has(/\bmkv\b|\.(avi|wmv|ts|m2ts)\b/i)) return 2;
  if (has(/\.(avi|wmv|m2ts)\b/i) || (!where.hevc && has(/\b(hevc|[hx]\.?265)\b/i))) return 2;
  if (has(/\bdts\b|dts-?hd|true-?hd/i)) return 1;
  return !where.apple && has(/\b(e-?ac-?3|ac-?3|ddp?\+?(?=[\s.]?[257][\s.][01])|ddp\+?|dd\+|dolby.?digital|atmos)/i) ? 1 : 0;
}

const TRACKS = 0x1654AE6B, SEGMENT = 0x18538067;
const text = (b, e) => new TextDecoder().decode(b.subarray(e.at, e.end)).replace(/\0+$/, '');
export function tracks(b) {
  if (vint(b, 0, true)?.v !== 0x1A45DFA3) return null;
  const seg = [...kids(b, 0, b.length)].find(e => e.id === SEGMENT), t = seg && [...kids(b, seg.at, b.length)].find(e => e.id === TRACKS); if (!t) return [];
  return [...kids(b, t.at, t.end)].filter(e => e.id === 0xAE).map(e => {
    const o = { type: 0, codec: '', lang: '' }; for (const x of kids(b, e.at, e.end)) { if (x.id === 0x83) o.type = uint(b, x); else if (x.id === 0x86) o.codec = text(b, x); else if (x.id === 0x22B59C) o.lang = text(b, x); }
    return o;
  }).filter(o => o.type === 1 || o.type === 2);
}
