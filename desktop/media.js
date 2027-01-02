// Motor del PC: FFmpeg, incluido en el programa, abre lo que Chromium no sabe leer y se lo pasa en trozos de MP4.
// La imagen va tal cual siempre que se puede; el sonido (Dolby, DTS, TrueHD…) se convierte a AAC sobre la marcha.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';

const win = process.platform === 'win32', dir = process.env.NEMO_FFMPEG || path.join(process.resourcesPath || '', 'ffmpeg');
const bin = n => path.join(dir, n + (win ? '.exe' : ''));
const live = new Map(), all = new Set();
const isWeb = u => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };
const num = v => Number.isFinite(+v) ? +v : 0;

// Un vídeo descargado llega con una dirección de Nemo y se abre por su archivo. local la cambia por la ruta; solo conoce lo descargado.
let local = () => null; export const setLocal = f => { local = f; };
const real = url => { const f = local(url); if (f) return 'file:' + f; if (!isWeb(url)) throw new Error('Dirección no válida'); return url; };
// Opciones de red comunes. La dirección y las cabeceras van como argumentos sueltos: nunca pasan por una consola.
function net(url, headers, long) {
  if (url.startsWith('file:')) return ['-protocol_whitelist', 'file,crypto'];
  const h = Object.entries(JSON.parse(headers || '{}')).filter(([k, v]) => /^[\w-]+$/.test(k) && !/[\r\n]/.test(v)).map(([k, v]) => `${k}: ${v}\r\n`).join('');
  return ['-protocol_whitelist', 'http,https,tcp,tls,crypto,hls', '-user_agent', 'Nemo/1.0', ...(h ? ['-headers', h] : []), '-rw_timeout', '20000000', ...(long ? ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_on_network_error', '1', '-reconnect_delay_max', '8'] : [])];
}
function start(name, args, stdio) { const p = spawn(bin(name), args, { stdio, windowsHide: true }); all.add(p); p.once('close', () => all.delete(p)); p.on('error', () => all.delete(p)); return p; }
function run(name, args, ms) {
  return new Promise((ok, ko) => {
    const p = start(name, args, ['ignore', 'pipe', 'ignore']), out = []; let size = 0; const t = setTimeout(() => p.kill(), ms);
    p.stdout.on('data', d => { size += d.length; if (size > 8e6) p.kill(); else out.push(d); });
    p.on('error', ko); p.on('close', c => { clearTimeout(t); c === 0 ? ok(Buffer.concat(out)) : ko(new Error('ffmpeg ' + c)); });
  });
}
export async function probe(url, headers) {
  url = real(url);
  const d = JSON.parse(await run('ffprobe', ['-v', 'error', ...net(url, headers), '-of', 'json', '-show_format', '-show_streams', url], 30000));
  return { dur: num(d.format?.duration), start: num(d.format?.start_time), format: d.format?.format_name || '', streams: (d.streams || []).filter(s => !s.disposition?.attached_pic).map(s => ({ i: s.index, type: s.codec_type, codec: s.codec_name || '', profile: String(s.profile || ''), level: num(s.level), w: num(s.width), h: num(s.height),
    transfer: s.color_transfer || '', dv: (s.side_data_list || []).some(x => /DOVI/i.test(x.side_data_type || '')), ch: num(s.channels), lang: s.tags?.language || '', title: s.tags?.title || '', def: !!s.disposition?.default, forced: !!s.disposition?.forced })) };
}
// Solo se puede empezar en un fotograma completo: se busca cuál hay antes del punto pedido.
async function keyframe(url, headers, t, zero) {
  if (t < 1) return 0;
  try { const s = (await run('ffprobe', ['-v', 'error', ...net(url, headers), '-select_streams', 'v:0', '-read_intervals', `${t + zero}%+#1`, '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', url], 15000)).toString(), k = parseFloat(s) - zero; return k >= 0 && k <= t + 1 ? k : t; } catch { return t; }
}
const FLAT = "zscale=t=linear:npl=100,tonemap=hable:desat=0,zscale=p=bt709:t=bt709:m=bt709:r=tv,"; // de HDR a imagen normal
export async function open({ url, headers, t = 0, zero = 0, video, codec, audio, ch, text, hdr, mode }, onCues) {
  url = real(url); if (![video, audio ?? 0, text ?? 0].every(Number.isInteger)) throw new Error('Datos no válidos');
  const base = await keyframe(url, headers, t, zero), id = randomUUID(), copy = mode !== 'h264', enc = process.env.NEMO_H264 || (win ? 'h264_mf' : process.platform === 'darwin' ? 'h264_videotoolbox' : 'libx264');
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', ...net(url, headers, true), ...(copy ? [] : ['-hwaccel', 'auto']), ...(base ? ['-ss', String(base + .01), '-noaccurate_seek'] : []), '-i', url,
    '-map', '0:' + video, ...(audio == null ? [] : ['-map', '0:' + audio]), ...(copy ? ['-c:v', 'copy', ...(codec === 'hevc' ? ['-tag:v', 'hvc1'] : [])] : ['-c:v', enc, '-vf', "scale=-2:'min(1080,ih)'," + (hdr && process.platform !== 'darwin' ? FLAT : '') + 'format=' + (/_mf|_video/.test(enc) ? 'nv12' : 'yuv420p'), '-b:v', '9M', '-g', '48', ...(enc === 'libx264' ? ['-preset', 'veryfast'] : enc === 'h264_videotoolbox' ? ['-allow_sw', '1', '-realtime', '1'] : [])]),
    '-c:a', 'aac', '-ac', String(Math.max(1, Math.min(6, ch || 2))), '-b:a', ch > 2 ? '448k' : '192k', '-sn', '-dn', '-map_metadata', '-1', '-map_chapters', '-1', '-max_muxing_queue_size', '4096', '-avoid_negative_ts', 'make_zero', '-use_editlist', '0', '-movflags', 'empty_moov+default_base_moof', '-frag_duration', '500000', '-f', 'mp4', 'pipe:1',
    ...(text == null ? [] : ['-map', '0:' + text, '-c:s', 'webvtt', '-flush_packets', '1', '-f', 'webvtt', 'pipe:3'])];
  const p = start('ffmpeg', args, ['ignore', 'pipe', 'pipe', 'pipe']), s = { p, err: '' }; live.set(id, s);
  p.stderr.on('data', d => { s.err = (s.err + d).slice(-800); });
  let rest = ''; p.stdio[3].setEncoding('utf8'); p.stdio[3].on('data', d => {
    const parts = (rest + d).replace(/\r/g, '').split('\n\n'); rest = parts.pop(); if (/-->.*\n[^]*\n$/.test(rest)) { parts.push(rest.trimEnd()); rest = ''; } // FFmpeg no cierra un subtítulo hasta que llega el siguiente
    const at = x => x.split(':').reduce((a, v) => a * 60 + parseFloat(v), 0) + base;
    const list = parts.map(b => { const l = b.split('\n'), n = l.findIndex(x => x.includes('-->')); if (n < 0) return null; const m = /([\d:.]+) --> ([\d:.]+)/.exec(l[n]); return m && { a: at(m[1]), b: at(m[2]), s: l.slice(n + 1).join('\n') }; }).filter(Boolean); if (list.length) onCues(id, list);
  });
  setTimeout(() => { if (!s.used) close(id); }, 30000); // nadie lo ha recogido
  return { id, base };
}
export function response(id) {
  const s = live.get(id); if (!s || s.used) return new Response('', { status: 404 }); s.used = true;
  s.p.once('close', () => live.delete(id));
  return new Response(Readable.toWeb(s.p.stdout, { strategy: { highWaterMark: 1 } }), { headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' } });
}
export function close(id) { const s = live.get(id); live.delete(id); s?.p.kill('SIGKILL'); }
export function closeAll() { for (const p of all) p.kill('SIGKILL'); }
export async function frame(url, t, headers) {
  url = real(url);
  const b = await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', ...net(url, headers), '-skip_frame', 'nokey', '-noaccurate_seek', '-ss', String(num(t)), '-i', url, '-frames:v', '1', '-an', '-sn', '-vf', 'scale=384:-2', '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'], 15000);
  if (!b.length) throw new Error('Sin imagen'); return b.toString('base64');
}
