// Biblioteca de la propia cuenta: enlaces guardados y archivos ya terminados. No añade torrents ni busca contenido.
import { json, native, NetError } from './http.js';
import { secret } from './store.js';
const API = 'https://api.alldebrid.com';

export async function call(path, form, key = secret('alldebrid')) {
  const opt = { method: form ? 'POST' : 'GET', form, headers: key ? { Authorization: 'Bearer ' + key } : {} };
  let r;
  try { r = await json(API + path, opt); } catch (e) {
    if (!native && e instanceof NetError) throw new Error('No se ha podido hablar con AllDebrid desde el navegador. En la app de Android TV y en la de PC sí funciona.');
    throw e;
  }
  if (r.data.status !== 'success') {
    const c = r.data.error?.code || '';
    throw new Error(c.startsWith('AUTH') ? 'AllDebrid no acepta la conexión. Vuelve a conectar la cuenta en Ajustes.' : 'AllDebrid: ' + (r.data.error?.message || r.status));
  }
  return r.data.data;
}
export const pinStart = () => call('/v4.1/pin/get', null, '');
export const pinCheck = p => call('/v4/pin/check', { pin: p.pin, check: p.check }, '');
export const user = key => call('/v4/user', null, key).then(d => d.user);

const VIDEO = /\.(mkv|mp4|m4v|mov|webm|avi|ts|m2ts|mpe?g|wmv)$/i;
export const flatten = nodes => (nodes || []).flatMap(f => f.e ? flatten(f.e) : [{ name: f.n, size: f.s, link: f.l }]);
export async function library() {
  const [links, mags] = await Promise.all([call('/v4/user/links'), call('/v4.1/magnet/status', { status: 'ready' })]);
  const ready = Object.values(mags.magnets || {}), groups = [];
  const saved = (links.links || []).filter(l => VIDEO.test(l.filename)).map(l => ({ name: l.filename, size: l.size, link: l.link }));
  if (saved.length) groups.push({ name: 'Enlaces guardados', saved: true, files: saved });
  for (let i = 0; i < ready.length; i += 50) {
    const part = ready.slice(i, i + 50), got = await call('/v4/magnet/files', part.map(m => ['id[]', m.id]));
    for (const m of got.magnets || []) {
      const all = flatten(m.files).filter(f => VIDEO.test(f.name)), files = all.filter(f => all.length < 2 || !/(^|[^a-z])sample([^a-z]|$)/i.test(f.name)); // las muestras sobran
      if (files.length) groups.push({ id: m.id, name: part.find(x => x.id == m.id)?.filename || 'Archivos', files });
    }
  }
  return groups;
}
// Borra de la cuenta, sin vuelta atrás. Los enlaces guardados van juntos; lo demás, de uno en uno y sin prisas, que AllDebrid limita los pedidos.
export async function remove({ links = [], ids = [] }, step = () => {}) {
  let bad = 0, done = 0; const total = links.length + ids.length;
  for (let i = 0; i < links.length; i += 50) { const l = links.slice(i, i + 50); await call('/v4/user/links/delete', l.map(x => ['links[]', x])).catch(() => { bad += l.length; }); step(done += l.length, total); }
  for (const id of ids) { await call('/v4/magnet/delete', { id: String(id) }).catch(() => { bad++; }); step(++done, total); await new Promise(r => setTimeout(r, 130)); }
  return bad;
}
async function settle(d) {
  for (let i = 0; d.delayed && !d.link; i++) {
    if (i > 24) throw new Error('AllDebrid sigue preparando el archivo. Prueba en unos minutos.');
    await new Promise(r => setTimeout(r, 5000));
    const s = await call('/v4/link/delayed', { id: d.delayed });
    if (s.status === 3) throw new Error('AllDebrid no ha podido preparar el archivo.');
    if (s.status === 2) return s.link;
  }
  if (!d.link) throw new Error('AllDebrid no ha devuelto ningún enlace.');
  return d.link;
}
export async function unlock(link) {
  const d = await call('/v4/link/unlock', { link });
  return { url: await settle(d), id: d.id, streams: (d.streams || []).filter(s => s.id) };
}
export const converted = async (id, stream) => settle(await call('/v4/link/streaming', { id, stream }));

// Addons Stremio: preparar un infoHash y localizar los enlaces de vídeo que AllDebrid devuelve.
const VIDEO_FILE = /\.(mkv|mp4|m4v|mov|webm|avi|ts|m2ts|mpe?g|wmv)$/i;
export function normalizeInfoHash(value) {
  const raw = String(value || '').trim();
  const xt = raw.match(/(?:^|[?&])xt=urn:btih:([^&]+)/i);
  const hash = (xt ? xt[1] : raw).replace(/^urn:btih:/i, '').trim();
  return /^(?:[a-f0-9]{40}|[a-z2-7]{32})$/i.test(hash) ? hash.toLowerCase() : '';
}
export async function uploadMagnet(infoHash) {
  const hash = normalizeInfoHash(infoHash);
  if (!hash) throw new Error('El addon ha devuelto un infoHash no válido.');
  const result = await call('/v4/magnet/upload', [['magnets[]', hash]]);
  const magnet = result.magnets?.[0];
  if (!magnet?.id) throw new Error(magnet?.error?.message || 'AllDebrid no ha aceptado el torrent.');
  return magnet;
}
export async function waitMagnet(id, onProgress = () => {}) {
  for (let i = 0; i < 180; i++) {
    const result = await call('/v4.1/magnet/status', [['id', String(id)]]);
    const magnet = (result.magnets || []).find(m => Number(m.id) === Number(id));
    if (!magnet) throw new Error('AllDebrid ya no encuentra este torrent.');
    onProgress(magnet);
    const code = Number(magnet.statusCode);
    if (code === 4) return magnet;
    if (code >= 5) throw new Error(magnet.status || 'AllDebrid no ha podido descargar el torrent.');
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  throw new Error('La preparación del torrent está tardando demasiado. Vuelve a intentarlo desde la fuente.');
}
export function flattenMagnetFiles(nodes) {
  let index = 0;
  const walk = (items, prefix = '') => (items || []).flatMap(node => {
    const name = [prefix, node.n].filter(Boolean).join('/');
    if (Array.isArray(node.e)) return walk(node.e, name);
    const current = { index: index++, name, size: Number(node.s) || 0, link: node.l || '' };
    return VIDEO_FILE.test(node.n || '') && current.link ? [current] : [];
  });
  return walk(nodes);
}
export async function magnetFiles(id) {
  const result = await call('/v4/magnet/files', [['id[]', String(id)]]);
  const magnet = (result.magnets || []).find(m => Number(m.id) === Number(id));
  return flattenMagnetFiles(magnet?.files);
}
