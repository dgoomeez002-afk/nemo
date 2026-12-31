// Motor del navegador: hace lo mismo que FFmpeg en el PC, pero dentro de la página y sin instalar nada.
// Lee MP4, MKV, WebM o TS (un archivo elegido o un enlace que se deje leer), pasa la imagen tal cual y convierte el sonido Dolby, DTS o TrueHD a AAC.
// Las piezas (Mediabunny, MPL-2.0) pesan: solo se descargan cuando un vídeo las necesita.
let lib = null; const kit = () => lib = lib || import('../motor-web/mediabunny.js').catch(e => { lib = null; throw e; });
const EXTRA = { ac3: ['ac3', 'registerAc3Decoder'], eac3: ['ac3', 'registerAc3Decoder'], dts: ['dts', 'registerDtsDecoder'], truehd: ['truehd', 'registerTrueHdDecoder'], mlp: ['truehd', 'registerTrueHdDecoder'], aac: ['aac-encoder', 'registerAacEncoder'] }, loaded = new Map();
const extra = name => { const x = EXTRA[name]; if (!x) return null; if (!loaded.has(x[0])) loaded.set(x[0], import(`../motor-web/${x[0]}.js`).then(m => m[x[1]](), e => { loaded.delete(x[0]); throw e; })); return loaded.get(x[0]); };
const files = new Map(), torrentFiles = new Map(), live = new Map(); let open1 = null, serial = 0;
// Un archivo del ordenador se trata como un enlace más.
export function fileUrl(file) { for (const u of files.keys()) { URL.revokeObjectURL(u); files.delete(u); } const u = URL.createObjectURL(file); files.set(u, file); return u; }
export const isFile = url => files.has(url) || torrentFiles.has(url);
export const isTorrent = url => torrentFiles.has(url);
// URL local opaca para reutilizar la ruta normal del reproductor; los bytes vienen del swarm.
export function torrentUrl(file) {
  const url = URL.createObjectURL(new Blob([], { type: file.type || 'application/octet-stream' }));
  torrentFiles.set(url, file); return url;
}
export function releaseTorrentUrl(url) { torrentFiles.delete(url); URL.revokeObjectURL(url); if (open1?.url === url) { open1.in.dispose(); open1 = null; } }
export const able = () => !!(globalThis.MediaSource || globalThis.ManagedMediaSource) && typeof WebAssembly === 'object';

// Una página https no puede leer enlaces http, aunque <video> sí los abra porque Chrome los pasa solo a https: se hace lo mismo.
export const secure = url => globalThis.location?.protocol === 'https:' && /^http:\/\/(?!localhost|127\.|\[::1\])/i.test(url) ? url.replace(/^http:/i, 'https:') : url;
let reason = ''; export const why = () => reason;
class Unreadable extends Error {}
// ¿Deja el servidor que una web lea el archivo a trozos? Devuelve la dirección final: volver a pasar por el addon en cada trozo lo saturaría.
async function reach(link) {
  const url = secure(link); let last;
  for (let n = 0; n < 2; n++) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
    try {
      const r = await fetch(url, { headers: { Range: 'bytes=0-1' }, signal: stop.signal });
      if (r.status === 206) { await r.arrayBuffer(); return r.url || url; }
      last = r.ok ? 'El servidor no da el archivo por partes.' : `El servidor responde con un error (${r.status}).`; if (r.ok || (r.status < 500 && r.status !== 429)) break;
    } catch { last = stop.signal.aborted ? 'El servidor tarda demasiado en responder.' : ''; } finally { clearTimeout(t); stop.abort(); }
    if (last === '') { // ¿no llega, o llega pero no da permiso? Sin leer nada, esta petición solo falla si no llega.
      const s2 = new AbortController(), t2 = setTimeout(() => s2.abort(), 10000);
      const there = await fetch(url, { mode: 'no-cors', signal: s2.signal }).then(() => true, () => false); clearTimeout(t2); s2.abort();
      if (there) throw new Unreadable('El servidor no deja que una web lea el archivo.'); last = 'No se ha podido conectar con el servidor.';
    }
    await new Promise(ok => setTimeout(ok, 1200));
  }
  throw new Unreadable(last);
}
async function input(url) {
  if (open1?.url === url) return open1; open1?.in.dispose(); open1 = null; reason = '';
  const file = files.get(url), torrent = torrentFiles.get(url);
  try {
    const at = file || torrent ? null : await reach(url), m = await kit();
    const src = file ? new m.BlobSource(file) : torrent ? new m.CustomSource({
      getSize: () => torrent.length,
      read: async (start, end) => new Uint8Array(await torrent.arrayBuffer({ start, end: end - 1 })),
      maxCacheSize: 64 * 2 ** 20
    }) : new m.UrlSource(at, { maxCacheSize: 64 * 2 ** 20, getRetryDelay: n => n < 6 ? Math.min(8, 2 ** n / 2) : null });
    const i = new m.Input({ source: src, formats: m.ALL_FORMATS });
    if (!await i.canRead()) throw new Unreadable('El archivo no es MP4, MKV, WebM ni TS.');
    return open1 = { url, m, in: i };
  } catch (e) { reason = e instanceof Unreadable ? e.message : 'No se ha podido leer el archivo.'; throw e; }
}
const NAMES = { avc: 'h264' };
export async function probe(url) {
  const { in: i } = await input(url), fmt = await i.getMimeType(), all = await i.getTracks(), streams = [];
  const dur = await i.getDurationFromMetadata() || await i.computeDuration();
  for (const t of all) {
    if (t.type !== 'video' && t.type !== 'audio') continue;
    const codec = await t.getCodec(), d = await t.getDisposition(), one = { i: t.id, type: t.type, codec: NAMES[codec] || codec || '', profile: '', level: 0, w: 0, h: 0, transfer: '', ch: 0, lang: (await t.getLanguageCode() || '').replace('und', ''), title: await t.getName() || '', def: d.default, forced: d.forced };
    if (t.type === 'video') { const c = await t.getColorSpace().catch(() => ({})); Object.assign(one, { w: await t.getDisplayWidth(), h: await t.getDisplayHeight(), mime: (await t.getCodecParameterString() || '').replace('hev1', 'hvc1'), transfer: { pq: 'smpte2084', hlg: 'arib-std-b67' }[c.transfer] || '' }); }
    else one.ch = await t.getNumberOfChannels();
    streams.push(one);
  }
  return { dur, start: 0, format: fmt, streams };
}
// Prepara el sonido: si hace falta, trae el descodificador, y el codificador AAC cuando el navegador no tiene uno que sirva.
async function sound(m, track) {
  await extra(await track.getCodec()); if (!await track.canDecode()) return null;
  const ch = await track.getNumberOfChannels(), rate = await track.getSampleRate(); let to = Math.min(6, ch); if (to > 2 && to < 6) to = 2;
  const good = n => m.canEncodeAudio('aac', { numberOfChannels: n, sampleRate: rate, bitrate: n > 2 ? 384000 : 192000 }).catch(() => false);
  if (!await good(to)) { await extra('aac').catch(() => {}); if (!await good(to)) to = 2; if (!await good(to)) return null; }
  return { sink: new m.AudioSampleSink(track), source: new m.AudioSampleSource({ codec: 'aac', bitrate: to > 2 ? 384000 : 192000, ...(to !== ch ? { transform: { numberOfChannels: to } } : {}) }) };
}
export async function open({ url, t = 0, video, audio, mode }) {
  if (mode !== 'copy') return { error: 'La imagen de este vídeo no se puede convertir aquí.' };
  const { m, in: i } = await input(url), all = await i.getTracks(), v = all.find(x => x.id === video && x.type === 'video'), a = all.find(x => x.id === audio && x.type === 'audio');
  const pics = new m.EncodedPacketSink(v), first = await pics.getKeyPacket(t) || await pics.getFirstKeyPacket(); if (!first) return { error: 'sin imagen' };
  const base = Math.max(0, first.timestamp), snd = a ? await sound(m, a) : null; if (a && !snd) return { error: 'sin sonido' };
  const id = ++serial, pipe = new TransformStream({}, { highWaterMark: 1 }, { highWaterMark: 8 }), pic = new m.EncodedVideoPacketSource(await v.getCodec());
  const out = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: .5 }), target: new m.AppendOnlyStreamTarget(pipe.writable) }), s = { dead: false, body: pipe.readable };
  out.addVideoTrack(pic); if (snd) out.addAudioTrack(snd.source); live.set(id, s);
  s.stop = () => { if (s.dead) return; s.dead = true; out.cancel().catch(() => {}); };
  (async () => {
    const images = pics.packets(first), sounds = snd?.sink.samples(base), config = await v.getDecoderConfig(); await out.start();
    let p = await images.next(), q = sounds ? await sounds.next() : { done: true }, meta = { decoderConfig: config };
    while (!s.dead && !(p.done && q.done)) { // siempre se avanza la pista que va por detrás
      if (!p.done && (q.done || p.value.timestamp <= q.value.timestamp)) { // los fotogramas anteriores al de arranque no se pueden ver: les falta su referencia
        if (p.value.timestamp >= base) { await pic.add(p.value.clone({ timestamp: p.value.timestamp - base }), meta); meta = undefined; } p = await images.next();
      } else { const x = q.value; if (x.timestamp >= base) { x.setTimestamp(x.timestamp - base); await snd.source.add(x); } x.close(); q = await sounds.next(); }
    }
    if (!q.done) q.value.close(); images.return?.(); sounds?.return?.(); if (!s.dead) await out.finalize();
  })().catch(e => { if (!s.dead) { console.warn('motor', e); s.stop(); pipe.writable.abort(e).catch(() => {}); } }).finally(() => live.delete(id));
  return { id, base };
}
// «Probar compatibilidad»: los mismos pasos que da el motor, uno a uno. Devuelve líneas [bien, texto] y el veredicto.
const SAYS = { h264: 'H.264', avc: 'H.264', hevc: 'HEVC', av1: 'AV1', vp9: 'VP9', aac: 'AAC', ac3: 'Dolby Digital', eac3: 'Dolby Digital+', dts: 'DTS', truehd: 'TrueHD', opus: 'Opus', flac: 'FLAC', mp3: 'MP3' };
export async function diagnose(url) {
  const lines = [], add = (ok, t) => { lines.push([!!ok, t]); return !!ok; }, S = globalThis.MediaSource || globalThis.ManagedMediaSource;
  if (!add(able(), able() ? 'Este navegador deja montar el vídeo por partes.' : 'Este navegador no deja montar el vídeo por partes.')) return { lines, good: false };
  let info; try { info = await probe(url); } catch { add(false, why() || 'No se ha podido leer el archivo.'); return { lines, good: false }; }
  add(true, 'El servidor deja leer el archivo.');
  const v = info.streams.find(s => s.type === 'video'), good = v && add(S.isTypeSupported(`video/mp4; codecs="${v.mime}"`), `Imagen ${SAYS[v.codec] || v.codec || 'desconocida'} (${v.mime || 'sin datos'}).`); let heard = 0;
  for (const s of info.streams.filter(x => x.type === 'audio')) { const { m, in: i } = await input(url), t = (await i.getTracks()).find(x => x.id === s.i), k = await sound(m, t).catch(() => null); if (add(k, `Sonido ${SAYS[s.codec] || s.codec || 'desconocido'}${s.lang ? ` (${s.lang})` : ''}.`)) heard++; }
  return { lines, good: !!good && heard > 0 };
}
export const stream = id => live.get(id)?.body;
export const close = id => { const s = live.get(id); live.delete(id); s?.stop(); };
