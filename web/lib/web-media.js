// Motor del navegador: hace lo mismo que FFmpeg en el PC, pero dentro de la página y sin instalar nada.
// Lee MP4, MKV, WebM o TS (un archivo elegido o un enlace que se deje leer), pasa la imagen tal cual y convierte el sonido Dolby, DTS o TrueHD a AAC.
// Las piezas (Mediabunny, MPL-2.0) pesan: solo se descargan cuando un vídeo las necesita.
let lib = null; const kit = () => lib ||= import('../motor-web/mediabunny.js').catch(e => { lib = null; throw e; });
const EXTRA = { ac3: ['ac3', 'registerAc3Decoder'], eac3: ['ac3', 'registerAc3Decoder'], dts: ['dts', 'registerDtsDecoder'], truehd: ['truehd', 'registerTrueHdDecoder'], mlp: ['truehd', 'registerTrueHdDecoder'], aac: ['aac-encoder', 'registerAacEncoder'] }, loaded = new Map();
const extra = name => { const x = EXTRA[name]; if (!x) return null; if (!loaded.has(x[0])) loaded.set(x[0], import(`../motor-web/${x[0]}.js`).then(m => m[x[1]](), e => { loaded.delete(x[0]); throw e; })); return loaded.get(x[0]); };
const files = new Map(), live = new Map(); let open1 = null, serial = 0;
// Un archivo del ordenador se trata como un enlace más.
export function fileUrl(file) { for (const u of files.keys()) { URL.revokeObjectURL(u); files.delete(u); } const u = URL.createObjectURL(file); files.set(u, file); return u; }
export const isFile = url => files.has(url);
export const able = () => !!(globalThis.MediaSource || globalThis.ManagedMediaSource) && typeof WebAssembly === 'object';

async function input(url) {
  if (open1?.url === url) return open1; open1?.in.dispose(); open1 = null;
  const m = await kit(), file = files.get(url);
  if (!file) { // ¿deja el servidor que una web lea el archivo a trozos?
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12000);
    try { const r = await fetch(url, { headers: { Range: 'bytes=0-1' }, signal: stop.signal }); if (r.status !== 206) throw new Error('sin trozos'); await r.arrayBuffer(); } finally { clearTimeout(t); stop.abort(); }
  }
  const src = file ? new m.BlobSource(file) : new m.UrlSource(url, { maxCacheSize: 64 * 2 ** 20, getRetryDelay: n => n < 6 ? Math.min(8, 2 ** n / 2) : null });
  return open1 = { url, m, in: new m.Input({ source: src, formats: m.ALL_FORMATS }) };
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
export const stream = id => live.get(id)?.body;
export const close = id => { const s = live.get(id); live.delete(id); s?.stop(); };
