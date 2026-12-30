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
  if (saved.length) groups.push({ name: 'Enlaces guardados', files: saved });
  for (let i = 0; i < ready.length; i += 50) {
    const part = ready.slice(i, i + 50), got = await call('/v4/magnet/files', part.map(m => ['id[]', m.id]));
    for (const m of got.magnets || []) {
      const files = flatten(m.files).filter(f => VIDEO.test(f.name));
      if (files.length) groups.push({ name: part.find(x => x.id == m.id)?.filename || 'Archivos', files });
    }
  }
  return groups;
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
