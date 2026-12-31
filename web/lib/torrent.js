// Cliente BitTorrent exclusivo del navegador. WebTorrent usa WebRTC: no conecta con peers TCP/UDP clásicos.
import WebTorrent from '../vendor/webtorrent.min.js';

let client = null, active = null;
const VIDEO = /\.(mkv|mk3d|mp4|m4v|mov|webm|ts|m2ts)$/i;
const getClient = () => client || (client = new WebTorrent());

export function supported() {
  return typeof RTCPeerConnection === 'function' && typeof ReadableStream === 'function';
}
  if (typeof source === 'string' && !/^magnet:\?/i.test(source) && !/^https?:\/\//i.test(source)) {
export function addTorrent(source, onUpdate = () => {}) {
  if (!supported()) throw new Error('Este navegador no dispone de WebRTC para leer torrents.');
  if (active) throw new Error('Ya hay un torrent cargado. Deténlo antes de abrir otro.');
  if (typeof source === 'string' && !/^magnet:\\?/i.test(source) && !/^https?:\\/\\//i.test(source)) {
    throw new Error('Pega un enlace magnet o una URL HTTP/HTTPS a un archivo .torrent.');
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const c = getClient();
    const torrent = c.add(source, { destroyStoreOnDestroy: true }, t => {
      if (settled) return;
      settled = true; active = t;
      const files = t.files.filter(f => VIDEO.test(f.name));
      if (!files.length) { stopTorrent(); return reject(new Error('El torrent no contiene vídeos compatibles (MP4, MKV, MOV, WebM o TS).')); }
      const update = () => onUpdate({ progress: t.progress || 0, downloaded: t.downloaded || 0, speed: t.downloadSpeed || 0, peers: t.numPeers || 0 });
      t.on('download', update); t.on('wire', update); t.on('warning', e => onUpdate({ warning: e.message || String(e) }));
      t.on('error', e => onUpdate({ error: e.message || String(e) }));
      update(); resolve({ torrent: t, files });
    });
    torrent.on('error', e => { if (!settled) { settled = true; reject(e); } else onUpdate({ error: e.message || String(e) }); });
  });
}

export function stopTorrent() {
  const old = active; active = null;
  if (old) old.destroy({ destroyStore: true }, () => {});
  if (client && !client.torrents.length) { client.destroy(() => {}); client = null; }
}

export const torrentStatus = () => active ? {
  progress: active.progress || 0, downloaded: active.downloaded || 0,
  speed: active.downloadSpeed || 0, peers: active.numPeers || 0
} : null;
