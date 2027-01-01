// Reproductor del programa de PC y del navegador. Mira qué lleva el vídeo: si Chromium lo sabe leer, va directo; si no, lo sirve el motor propio.
import { h } from './dom.js';
import { native } from './http.js';
import { label } from './quality.js';
import { webEngine, track, codec } from './engine.js';
import * as inPage from './web-media.js';

const TEXT = ['subrip', 'ass', 'ssa', 'mov_text', 'webvtt', 'text'], hex = n => n.toString(16).padStart(2, '0').toUpperCase();
const NAMES = { h264: 'avc', av1: 'av01', truehd: 'true-hd', ass: 'ssa', mov_text: 'subrip' };
const MS = globalThis.MediaSource || globalThis.ManagedMediaSource, plays = t => !!MS?.isTypeSupported(t);
// En el PC trabaja FFmpeg; en el navegador, o con un archivo del ordenador, el motor de la página.
const motor = url => native?.media && !inPage.isFile(url) ? { ...native.media, body: async id => (await fetch('/__media/' + id)).body } : { ...inPage, body: async id => inPage.stream(id) };
// Tipo MP4 de la pista de vídeo, para saber si se puede pasar tal cual.
export function mime(v) {
  if (v.mime) return v.mime;
  const l = v.level > 0 ? v.level : 0;
  if (v.codec === 'h264') return `avc1.${/10/.test(v.profile) ? '6E00' : /high/i.test(v.profile) ? '6400' : /main/i.test(v.profile) ? '4D40' : '42E0'}${hex(l || 40)}`;
  if (v.codec === 'hevc') return /10/.test(v.profile) ? `hvc1.2.4.L${l || 153}.B0` : `hvc1.1.6.L${l || 120}.B0`;
  if (v.codec === 'av1') return `av01.0.${String(l || 12).padStart(2, '0')}M.${/2020|2084|67/.test(v.transfer) ? '10' : '08'}`;
  if (v.codec === 'vp9') return /2/.test(v.profile) ? 'vp09.02.51.10' : 'vp09.00.51.08';
  return '';
}
export function deskEngine(on, box) {
  let real = null, dead = false, turn = 0; const waiting = [];
  const later = name => (...a) => real ? real[name]?.(...a) : waiting.push([name, a]);
  return {
    get video() { return real?.video; }, why: () => !native?.media && real && !real.say ? inPage.why() : '', say: t => real?.say?.(t) || '',
    async load(url, pos, headers) {
      const me = ++turn; real?.destroy(); real = null; on({ pos, dur: 0, playing: false, buffering: true, audio: [], text: [], w: 0, h: 0 });
      // Se mira dos veces: si un servidor lento falla a la primera, abrirlo a ciegas podría dejarlo sin sonido.
      const head = JSON.stringify(headers || {}); let info = { error: 1 }; const media = motor(url), mine = native?.media && !inPage.isFile(url); for (let i = 0; i < (mine ? 2 : inPage.able() ? 1 : 0) && info.error && !/\.m3u8(\?|$)/i.test(url); i++) { info = await media.probe(url, head).catch(() => ({ error: 1 })); if (dead || me !== turn) return; }
      const v = info.streams?.find(s => s.type === 'video'), a = (info.streams || []).filter(s => s.type === 'audio'), t = (info.streams || []).filter(s => s.type === 'subtitle' && TEXT.includes(s.codec));
      const simple = /mp4|mov/.test(info.format || '') && v && plays(`video/mp4; codecs="${mime(v)}"`) && a.length < 2 && a.every(x => ['aac', 'mp3', 'opus', 'flac'].includes(x.codec)) && !t.length;
      if (!v || !(info.dur > 0) || simple || (!mine && (!plays(`video/mp4; codecs="${mime(v)}"`) || /webm/.test(info.format)))) { real = webEngine(on, box); real.load(url, pos); } else { real = muxEngine(on, box, info, v, a, t, media); real.load(url, pos, head); }
      for (const [n, x] of waiting.splice(0)) real[n]?.(...x);
    },
    play: later('play'), pause: later('pause'), seek: later('seek'), speed: later('speed'), fit: later('fit'), volume: later('volume'), audio: later('audio'), text: later('text'),
    destroy() { dead = true; turn++; real?.destroy(); },
  };
}
function muxEngine(on, box, info, v, audios, texts, media) {
  const video = h('video', { playsinline: true, autoplay: true }); if (!globalThis.MediaSource) video.disableRemotePlayback = true; box.prepend(video);
  const es = audios.find(x => /^(spa|es)/.test(x.lang)), hdr = v.dv ? 'Dolby Vision' : v.transfer === 'smpte2084' ? 'HDR' : v.transfer === 'arib-std-b67' ? 'HLG' : '';
  let url, head, aud = es || audios.find(x => x.def) || audios[0] || null, txt = null, cues = [], turn = 0, id = null, target = null, ended = false, dead = false, error = null, tries = 0;
  let mode = plays(`video/mp4; codecs="${mime(v)}"`) ? 'copy' : 'h264', ms, sb;
  const type = () => `video/mp4; codecs="${mode === 'copy' ? mime(v) : 'avc1.640028'}${aud ? ',mp4a.40.2' : ''}"`;
  const row = (s, i, onNow) => track({ s, lang: s.lang, label: s.title, mime: /atmos/i.test(s.profile) ? 'eac3-joc' : NAMES[s.codec] || s.codec, ch: s.ch, forced: s.forced, on: onNow }, i);
  const where = () => target ?? video.currentTime;
  const send = () => { if (dead) return; on({ pos: where(), dur: info.dur, playing: !video.paused && !ended, buffering: !error && !ended && (target != null || (!video.paused && video.readyState < 3)), ended, error, w: v.w, h: v.h, res: label(v.w, v.h), hdr, codec: codec(NAMES[v.codec] || v.codec),
    audio: audios.map((s, i) => row(s, i, s === aud)), text: texts.map((s, i) => row(s, i, s === txt)) }); };
  const timer = setInterval(() => { send(); trim(); }, 500);
  for (const e of ['play', 'pause', 'playing', 'waiting', 'seeked']) video.addEventListener(e, send);
  video.addEventListener('ended', () => { ended = true; send(); });
  video.addEventListener('error', () => { if (!dead && video.error) broken(); });
  const heard = e => { if (e.source === window && e.data?.nemoCues?.[0] === id && txt) cues.push(...e.data.nemoCues[1]); }; addEventListener('message', heard);
  // Si la tarjeta gráfica no puede con la imagen original, se convierte también.
  function broken() { const t = where(); if (mode === 'copy') { mode = 'h264'; build().then(() => start(t)); } else { error = 'formato'; send(); } }
  const idle = () => new Promise(ok => sb.updating ? sb.addEventListener('updateend', ok, { once: true }) : ok());
  const ahead = () => { const b = video.buffered, t = where(); for (let i = 0; i < b.length; i++) if (t >= b.start(i) - .5 && t <= b.end(i) + .5) return b.end(i) - t; return 0; };
  const has = t => { const b = video.buffered; for (let i = 0; i < b.length; i++) if (t >= b.start(i) && t < b.end(i) - .3) return true; return false; };
  async function clear(from, to) { await idle(); if (ms.readyState === 'closed' || to <= from) return; sb.remove(from, to); await idle(); }
  let trimming = false; async function trim() { if (trimming || !sb || sb.updating || !video.buffered.length || video.currentTime - video.buffered.start(0) < 60) return; trimming = true; try { await clear(0, video.currentTime - 30); } catch { /* se hará luego */ } trimming = false; }
  function build() {
    return new Promise(ok => { ms = new MS(); sb = null; ms.addEventListener('sourceopen', () => { ms.duration = info.dur; sb = ms.addSourceBuffer(type()); ok(); }, { once: true }); video.src = URL.createObjectURL(ms); });
  }
  async function start(t) {
    const me = ++turn, mineNow = () => !dead && me === turn; target = t = Math.max(0, Math.min(t, info.dur - 1)); ended = false; cues = []; if (id) media.close(id); id = null; send();
    const s = await media.open({ url, headers: head, t: txt ? Math.max(0, t - 8) : t, zero: info.start, video: v.i, codec: v.codec, audio: aud?.i ?? null, ch: aud?.ch, text: txt?.i ?? null, hdr: !!hdr, mode }).catch(() => ({ error: 1 }));
    if (!mineNow()) { if (s.id) media.close(s.id); return; } if (s.error) { error = 'formato'; return send(); }
    id = s.id;
    try {
      const r = (await media.body(s.id)).getReader(); if (!mineNow()) return void r.cancel().catch(() => {});
      if (ms.readyState !== 'open' && ms.readyState !== 'ended') await build();
      await idle(); if (ms.readyState === 'open') sb.abort(); await clear(0, Infinity); if (!mineNow()) return; ms.duration = info.dur; sb.timestampOffset = s.base;
      let got = 0;
      for (;;) {
        const { done, value } = await r.read(); if (!mineNow()) return void r.cancel().catch(() => {}); if (done) break;
        got += value.length;
        for (let ok = false; !ok;) {
          await idle(); if (!mineNow()) return void r.cancel().catch(() => {});
          try { sb.appendBuffer(value); ok = true; } catch (e) { if (e.name !== 'QuotaExceededError') throw e; await clear(0, video.currentTime - 8); await new Promise(x => setTimeout(x, 400)); }
        }
        await idle(); if (!mineNow()) return void r.cancel().catch(() => {});
        if (target != null && video.buffered.length && video.buffered.end(video.buffered.length - 1) > target + .3) { video.currentTime = Math.max(target, video.buffered.start(0)); target = null; tries = 0; }
        while (mineNow() && target == null && ahead() > 40) await new Promise(x => setTimeout(x, 300));
      }
      await idle(); if (!mineNow()) return; const end = video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0;
      if (!got) { if (mode === 'copy') return broken(); error = 'formato'; return send(); }
      if (end < info.dur - 15 && tries++ < 3) return resume(end); // se cortó la conexión: sigue donde se quedó
      if (target != null) { video.currentTime = Math.min(target, Math.max(0, end - .1)); target = null; } if (ms.readyState === 'open') ms.endOfStream();
    } catch { if (mineNow()) broken(); }
  }
  // Espera a gastar lo que ya hay antes de volver a pedir.
  async function resume(end) { const me = turn; while (!dead && me === turn && video.currentTime < end - 1.5) await new Promise(x => setTimeout(x, 300)); if (!dead && me === turn) start(video.currentTime); }
  return {
    video, say: t => txt ? cues.filter(c => t >= c.a && t < c.b).map(c => c.s.replace(/<[^>]*>|\{\\[^}]*\}/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')).join('\n') : '',
    async load(u, pos, hd) { url = u; head = hd; await build(); if (!dead) { video.play().catch(() => {}); start(pos > 5 ? pos : 0); } },
    play: () => { video.play().catch(() => {}); }, pause: () => video.pause(), speed: x => { video.defaultPlaybackRate = video.playbackRate = x; }, fit: i => { video.style.objectFit = ['contain', 'cover', 'fill'][i]; },
    volume: x => { video.muted = x === 0; video.volume = x; },
    seek(t) { ended = false; if (target == null && has(t)) { video.currentTime = t; send(); } else start(t); },
    audio(t) { if (t.s === aud) return; aud = t.s; start(where()); }, text(t) { const s = t?.s || null; if (s === txt) return; txt = s; if (s) start(where()); else { cues = []; send(); } },
    destroy() { dead = true; turn++; clearInterval(timer); removeEventListener('message', heard); if (id) media.close(id); video.pause(); const u = video.src; video.removeAttribute('src'); video.load(); URL.revokeObjectURL(u); video.remove(); },
  };
}
