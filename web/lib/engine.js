// Dos motores con la misma forma: el <video> del navegador y el reproductor nativo de Android.
// Avisan con on(estado): { pos, dur, playing, buffering, ended, error, w, h, res, hdr, codec, audio: [], text: [] }.
import { h } from './dom.js';
import { native } from './http.js';
import { label } from './quality.js';
import { pref } from './store.js';

const names = (() => { try { return new Intl.DisplayNames('es', { type: 'language', fallback: 'none' }); } catch { return null; } })();
export function language(code) {
  if (!code || /^(und|mis|zxx)$/.test(code)) return '';
  let n; try { n = names?.of(code); } catch { /* código desconocido */ }
  n = n || code; return n[0].toUpperCase() + n.slice(1);
}
const CODECS = [[/eac3-joc/, 'Dolby Digital+ Atmos'], [/eac3|ec-3/, 'Dolby Digital+'], [/ac3|ac-3/, 'Dolby Digital'], [/true-hd/, 'Dolby TrueHD'], [/dts/, 'DTS'], [/mp4a|aac/, 'AAC'], [/opus/, 'Opus'], [/flac/, 'FLAC'], [/vorbis/, 'Vorbis'], [/audio\/mpeg/, 'MP3'],
  [/subrip/, 'SRT'], [/ssa/, 'ASS'], [/vtt/, 'VTT'], [/pgs|vobsub|dvbsubs/, 'Imagen'], [/dolby-vision/, 'Dolby Vision'], [/hevc/, 'HEVC'], [/av01/, 'AV1'], [/avc/, 'H.264'], [/vp9/, 'VP9']];
export const codec = mime => CODECS.find(([r]) => r.test(mime || ''))?.[1] || '';
const channels = n => ({ 1: 'Mono', 2: 'Estéreo', 6: '5.1', 8: '7.1' }[n] || '');
export function track(t, i) {
  const lang = language(t.lang), own = t.label && t.label !== lang ? t.label : '';
  return { ...t, name: lang || own || 'Pista ' + (i + 1), detail: [lang && own, codec(t.mime), channels(t.ch), t.forced && 'forzados'].filter(Boolean).join(' · ') };
}

let plays = 0;
export function androidEngine(on) {
  // Cada vídeo lleva su número: los avisos que aún llegan del anterior no son para este.
  const n = ++plays;
  globalThis.__player = s => (s.n ?? n) === n && on({ ...s, codec: codec(s.mime), res: label(s.w, s.h), audio: s.audio.map(track), text: s.text.map(track) });
  const cmd = (name, a = 0, b = 0) => native.player(name, a, b);
  return {
    load: (url, pos, headers) => { native.load(JSON.stringify({ n, url, pos, headers, rate: pref('play.rate', false) })); cmd('sub', pref('sub.size', 1), pref('sub.back', false) ? 1 : 0); },
    play: () => cmd('play'), pause: () => cmd('pause'), seek: t => cmd('seek', t), peek: t => cmd('peek', t), speed: x => cmd('speed', x), fit: i => cmd('fit', i), volume: x => cmd('volume', x),
    audio: t => cmd('audio', t.g, t.t), text: t => t ? cmd('text', t.g, t.t) : cmd('text', -1),
    destroy() { cmd('stop'); globalThis.__player = () => {}; },
  };
}

export function webEngine(on, box) {
  let hls = null, dead = false, error = null;
  const video = h('video', { playsinline: true, autoplay: true, 'x-webkit-airplay': 'allow' }); box.prepend(video);
  const list = (l, f) => [...(l || [])].map((t, i) => track({ i, lang: t.language || t.lang, label: t.label || t.name || '', on: f(t, i) }, i));
  const send = () => {
    if (dead) return;
    on({ pos: video.currentTime, dur: isFinite(video.duration) ? video.duration : 0, playing: !video.paused && !video.ended, buffering: !error && !video.paused && !video.ended && video.readyState < 3, ended: video.ended, error,
      w: video.videoWidth, h: video.videoHeight, res: label(video.videoWidth, video.videoHeight), codec: '', hdr: '',
      audio: hls ? list(hls.audioTracks, (_, i) => i === hls.audioTrack) : list(video.audioTracks, t => t.enabled), text: list(video.textTracks, t => t.mode === 'showing') });
  };
  const timer = setInterval(send, 500);
  for (const e of ['play', 'pause', 'playing', 'waiting', 'seeked', 'ended', 'loadedmetadata', 'resize']) video.addEventListener(e, send);
  const broken = () => { error = 'formato'; send(); };
  video.addEventListener('error', () => { if (video.getAttribute('src')) broken(); });
  return {
    video,
    load(url, pos) {
      error = null; hls?.destroy(); hls = null;
      video.addEventListener('loadedmetadata', () => { if (pos > 5) video.currentTime = pos; }, { once: true });
      if (/\.m3u8(\?|$)/i.test(url) && globalThis.Hls?.isSupported()) {
        video.removeAttribute('src'); hls = new Hls(); hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) broken(); }); hls.loadSource(url); hls.attachMedia(video);
      } else video.src = url;
      video.play().catch(() => {});
    },
    play: () => video.play().catch(() => {}), pause: () => video.pause(), seek: t => { video.currentTime = t; }, speed: x => { video.defaultPlaybackRate = video.playbackRate = x; }, fit: i => { video.style.objectFit = ['contain', 'cover', 'fill'][i]; },
    volume: x => { video.muted = x === 0; video.volume = x; },
    audio: t => { if (hls) hls.audioTrack = t.i; else [...(video.audioTracks || [])].forEach((a, i) => { a.enabled = i === t.i; }); send(); },
    text: t => { [...video.textTracks].forEach((a, i) => { a.mode = t && i === t.i ? 'showing' : 'disabled'; }); send(); },
    destroy() { dead = true; clearInterval(timer); hls?.destroy(); video.removeAttribute('src'); video.load(); video.remove(); },
  };
}
