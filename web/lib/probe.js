// Qué puede abrir este navegador: por el texto de la fuente antes de abrirla, y leyendo el archivo en la prueba.
import { native, bytes } from './http.js';
import { kids, vint, uint } from './chapters.js';

const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || (/Safari\//.test(navigator.userAgent) && !/Chrome|Chromium|Edg/.test(navigator.userAgent));
let hevc = null;
const canHevc = () => hevc ??= !!document.createElement('video').canPlayType('video/mp4; codecs="hvc1.2.4.L153.B0"');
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
const TYPES = { 'V_MPEG4/ISO/AVC': ['H.264', 'video/mp4; codecs="avc1.640028"'], 'V_MPEGH/ISO/HEVC': ['HEVC', 'video/mp4; codecs="hvc1.2.4.L153.B0"'], V_AV1: ['AV1', 'video/mp4; codecs="av01.0.12M.10"'], V_VP9: ['VP9', 'video/mp4; codecs="vp09.00.40.08"'],
  A_AAC: ['AAC', 'audio/mp4; codecs="mp4a.40.2"'], A_EAC3: ['Dolby Digital+', 'audio/mp4; codecs="ec-3"'], A_AC3: ['Dolby Digital', 'audio/mp4; codecs="ac-3"'], A_OPUS: ['Opus', 'audio/mp4; codecs="opus"'], A_FLAC: ['FLAC', 'audio/mp4; codecs="flac"'], 'A_MPEG/L3': ['MP3', 'audio/mpeg'], A_DTS: ['DTS', ''], A_TRUEHD: ['TrueHD', ''] };
const kind = codec => TYPES[Object.keys(TYPES).find(k => codec.startsWith(k))] || [codec.replace(/^[AV]_/, ''), ''];

// Comprueba si aquí se podría convertir este vídeo mientras se ve. Devuelve líneas [bien, texto] y el veredicto.
export async function probe(url, headers) {
  const out = [], add = (ok, t) => { out.push([ok, t]); return ok; }, Source = globalThis.ManagedMediaSource || globalThis.MediaSource;
  const can = t => !!t && !!Source?.isTypeSupported?.(t);
  add(!!Source, Source ? 'Este navegador deja montar el vídeo por partes.' : 'Este navegador no deja montar el vídeo por partes.');
  let head = null;
  try { const at = performance.now(); head = await bytes(url, 0, 524288, headers); add(true, `El servidor deja leer el archivo (${(head.length * 8 / 1e3 / Math.max(1, performance.now() - at)).toFixed(0)} Mb/s).`); }
  catch (e) { add(false, e.message === 'El servidor no da trozos.' ? 'El servidor no da el archivo por partes.' : 'El servidor no deja que una web lea el archivo.'); }
  let middle = false; if (head) { for (const at of [50e6, 1e6]) if (!middle) try { middle = (await bytes(url, at, 65536, headers)).length > 0; } catch { /* más corto, o sin saltos */ } add(middle, middle ? 'Se puede saltar a otro punto.' : 'No se ha podido saltar a otro punto.'); }
  let list = head && tracks(head), good = false;
  if (head && !list) add(false, String.fromCharCode(...head.subarray(4, 8)) === 'ftyp' ? 'Es un MP4: no hace falta convertirlo.' : 'No es un MKV.');
  else if (list) {
    if (!list.length) add(false, 'No se han encontrado las pistas al principio del archivo.');
    for (const t of list) { const [name, type] = kind(t.codec); add(can(type), (t.type === 1 ? 'Vídeo ' : 'Audio ') + name + (t.lang && t.lang !== 'und' ? ` (${t.lang})` : '') + (can(type) ? ': compatible.' : ': no compatible.')); }
    const ok = n => list.some(t => t.type === n && can(kind(t.codec)[1])); good = !!Source && middle && ok(1) && ok(2);
  }
  return { lines: out, good };
}
