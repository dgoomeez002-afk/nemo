// Descargas: archivos de tu cuenta de AllDebrid guardados en este ordenador, para verlos sin conexión.
// Cada archivo se baja como «nombre.parte» y solo toma su nombre al estar completo. Se puede parar y seguir.
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';

const MAX = 2, isWeb = u => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };
const TYPES = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime' };
// Nombre que admiten Windows y Mac.
export const clean = n => { const s = String(n || '').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, ''), e = path.extname(s).slice(0, 8), b = s.slice(0, s.length - path.extname(s).length).slice(0, 150).trim() || 'Vídeo'; return (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(b) ? '_' + b : b) + e; };

export function downloads({ file, dir, fetch, tell, trash }) {
  let list = []; try { list = JSON.parse(readFileSync(file, 'utf8')); if (!Array.isArray(list)) list = []; } catch { /* primera vez */ }
  for (const x of list) if (x.state === 'baja' || x.state === 'espera') { x.state = 'parada'; x.auto = 1; } // se cerró a medias: seguirá sola al abrir
  const live = new Map(), part = x => x.file + '.parte', find = id => list.find(x => x.id === id); let told = 0;
  const keep = () => { try { writeFileSync(file, JSON.stringify(list)); } catch { /* sin permiso */ } };
  const view = () => list.map(({ id, link, name, size, done, state, error, at, auto }) => ({ auto: !!auto, id, link, name, size, done, state: state === 'lista' && !existsSync(find(id).file) ? 'falta' : state, error, at, speed: live.get(id)?.speed || 0 }));
  const say = now => { if (!now && Date.now() - told < 400) return; told = Date.now(); tell(view()); };
  const set = (x, state, error = '') => { delete x.auto; x.state = state; x.error = error; keep(); say(true); };
  async function room(x) { try { const s = await fs.statfs(path.dirname(x.file)); return s.bavail * s.bsize > x.size - x.done + 3e8; } catch { return true; } }
  async function free(name) { const d = dir(), e = path.extname(name), b = name.slice(0, name.length - e.length); await fs.mkdir(d, { recursive: true }); for (let i = 1; ; i++) { const f = path.join(d, i > 1 ? `${b} (${i})${e}` : name); if (!existsSync(f) && !existsSync(f + '.parte') && !list.some(x => x.file === f)) return f; } }
  function next() { for (const x of list) { if (live.size >= MAX) return; if (x.state === 'espera' && x.url && !live.has(x.id)) take(x); } }
  async function take(x) {
    const stop = new AbortController(), me = { stop, speed: 0 }; live.set(x.id, me); set(x, 'baja'); let out = null, tries = 0;
    try {
      for (;;) {
        try {
          x.done = await fs.stat(part(x)).then(s => s.size, () => 0);
          if (!(x.size && x.done === x.size)) {
            const r = await fetch(x.url, { headers: x.done ? { Range: `bytes=${x.done}-` } : {}, credentials: 'omit', signal: stop.signal });
            if (r.status === 416 && x.done) { await fs.rm(part(x), { force: true }); throw new Error('otra vez'); }
            if (!r.ok) throw Object.assign(new Error('enlace'), { end: r.status >= 400 && r.status < 500 && r.status !== 429 });
            if (/text\/html|application\/json/i.test(r.headers.get('content-type') || '')) throw Object.assign(new Error('enlace'), { end: true });
            if (x.done && r.status !== 206) x.done = 0; // el servidor no sabe seguir: se empieza de nuevo
            const long = Number(r.headers.get('content-length')) || 0; if (long) x.size = x.done + long;
            if (!await room(x)) throw Object.assign(new Error('espacio'), { end: true });
            out = await fs.open(part(x), x.done ? 'a' : 'w'); let t = Date.now(), had = x.done;
            for await (const c of r.body) { await out.writeFile(c); x.done += c.length; tries = 0; const n = Date.now(); if (n - t > 1500) { me.speed = (x.done - had) / (n - t) * 1000; t = n; had = x.done; } say(); }
            await out.close(); out = null; if (x.size && x.done < x.size) throw new Error('corte');
          }
          if (stop.signal.aborted) return;
          await fs.rename(part(x), x.file); x.url = ''; x.size = x.done; x.at = Date.now(); return set(x, 'lista');
        } catch (e) {
          await out?.close().catch(() => {}); out = null; if (stop.signal.aborted) return;
          const disk = /ENOSPC/.test(e.code || '') || e.message === 'espacio';
          if (disk || e.end || /EACCES|EPERM|EROFS|ENOENT/.test(e.code || '') || ++tries > 6) return set(x, 'error', disk ? 'No queda espacio en el disco.' : e.message === 'enlace' ? 'El enlace ya no vale. Pulsa Reintentar para pedir otro.' : /EACCES|EPERM|EROFS/.test(e.code || '') ? 'No se puede escribir en la carpeta. Elige otra.' : 'Se ha cortado la conexión. Pulsa Reintentar cuando vuelva.');
          me.speed = 0; say(true); await new Promise(r => { const t = setTimeout(r, Math.min(20000, 1500 * tries)); stop.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); }); if (stop.signal.aborted) return;
        }
      }
    } finally { live.delete(x.id); keep(); next(); }
  }
  const halt = async id => { const m = live.get(id); m?.stop.abort(); for (let i = 0; i < 40 && live.has(id); i++) await new Promise(r => setTimeout(r, 50)); };
  return {
    list: view,
    path: id => { const x = find(id); return x?.state === 'lista' ? x.file : null; },
    // Nueva, o la misma con un enlace recién pedido: sigue por donde iba.
    async add({ link, url, name, size }) {
      if (!isWeb(url) || typeof link !== 'string' || !link) throw new Error('Enlace no válido.');
      let x = list.find(y => y.link === link); if (x?.state === 'lista' && existsSync(x.file)) return x.id; if (x && live.has(x.id)) return x.id;
      if (!x) { x = { id: randomUUID(), link, name: String(name).slice(0, 300), size: Number(size) || 0, done: 0, at: Date.now(), file: await free(clean(name)) }; list.unshift(x); } else if (x.state === 'lista') { x.done = 0; await fs.mkdir(path.dirname(x.file), { recursive: true }).catch(() => {}); }
      x.url = url; set(x, 'espera'); next(); return x.id;
    },
    async stop(id) { const x = find(id); if (!x || !['baja', 'espera'].includes(x.state)) return; set(x, 'parada'); await halt(id); set(x, 'parada'); },
    async drop(id) { const x = find(id); if (!x) return; await halt(id); list = list.filter(y => y !== x); keep(); await fs.rm(part(x), { force: true }).catch(() => {}); if (x.state === 'lista' && existsSync(x.file)) await trash(x.file).catch(() => fs.rm(x.file, { force: true })); say(true); },
    busy: () => live.size > 0, close: () => { for (const m of live.values()) m.stop.abort(); keep(); }, // se quedan como estaban: al volver a abrir se sabe que iban a medias
  };
}
// El archivo, a trozos: así el reproductor puede saltar a cualquier punto.
export function serve(file, range) {
  let size; try { size = statSync(file).size; } catch { return new Response('', { status: 404 }); }
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', m = /^bytes=(\d*)-(\d*)$/.exec(range || ''); let a = 0, b = size - 1;
  if (m && (m[1] || m[2])) { if (m[1]) { a = Number(m[1]); if (m[2]) b = Math.min(b, Number(m[2])); } else a = Math.max(0, size - Number(m[2])); if (a > b) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } }); }
  return new Response(Readable.toWeb(createReadStream(file, { start: a, end: b })), { status: m ? 206 : 200, headers: { 'Content-Type': type, 'Content-Length': String(b - a + 1), 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${a}-${b}/${size}` } : {}) } });
}
