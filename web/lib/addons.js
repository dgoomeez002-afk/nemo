// Cliente del protocolo abierto de addons de Stremio. No trae ninguno instalado.
import { http, json } from './http.js';
import { secret, setSecret } from './store.js';
export const addons = () => secret('addons');
export const base = u => u.replace(/\/manifest\.json(\?.*)?$/, '');

export function cleanUrl(raw) {
  let u; try { u = new URL(raw.trim().replace(/^stremio:\/\//i, 'https://')); } catch { throw new Error('Escribe la dirección completa del addon, terminada en manifest.json.'); }
  if (!/^https?:$/.test(u.protocol)) throw new Error('La dirección debe empezar por https:// o http://.');
  if (!u.pathname.endsWith('/manifest.json')) u.pathname = u.pathname.replace(/\/$/, '') + '/manifest.json';
  return u.href;
}
export async function install(raw) {
  const url = cleanUrl(raw), { data: m } = await json(url);
  if (!m?.id || !m.name || !Array.isArray(m.resources)) throw new Error('Esa dirección no es un addon válido.');
  if (m.behaviorHints?.configurationRequired) throw new Error('Este addon se configura antes en su web. Pega aquí la dirección que te dé.');
  const manifest = { id: m.id, name: m.name, version: m.version, description: m.description, types: m.types || [], idPrefixes: m.idPrefixes, resources: m.resources, catalogs: m.catalogs || [], logo: m.logo };
  await setSecret('addons', [...addons().filter(a => a.url !== url), { url, manifest }]);
  return manifest;
}
export const remove = url => setSecret('addons', addons().filter(a => a.url !== url));

export function supports(m, resource, type, id) {
  return m.resources.some(r => {
    const full = typeof r === 'object';
    if ((full ? r.name : r) !== resource) return false;
    const types = full && r.types || m.types, pre = full && r.idPrefixes || m.idPrefixes;
    return (!types?.length || types.includes(type)) && (!id || !pre?.length || pre.some(p => id.startsWith(p)));
  });
}
export function path(resource, type, id, extra) {
  const ex = extra && Object.entries(extra).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `/${resource}/${encodeURIComponent(type)}/${encodeURIComponent(id)}${ex ? '/' + ex : ''}.json`;
}
const get = async (a, ...p) => { const { status, text } = await http(base(a.url) + path(...p)); let data; try { data = JSON.parse(text); } catch { if (status < 400) throw new Error('Respuesta no válida.'); } if (status === 429) throw new Error('pide esperar unos minutos, ha recibido demasiadas consultas.'); if (status >= 400) throw new Error('Error ' + status); return data; };

const extras = c => (c.extra || []).concat((c.extraSupported || []).map(name => ({ name, isRequired: (c.extraRequired || []).includes(name) })));
const item = m => ({ kinds: Array.isArray(m.genres) ? m.genres.filter(g => typeof g === 'string') : [], type: m.type, id: m.id, title: m.name, year: String(m.releaseInfo || m.year || '').slice(0, 4), poster: m.poster, background: m.background, overview: m.description });
const KIND = { movie: 'Películas', series: 'Series', channel: 'Canales', tv: 'Televisión' };
// Cada fila: nombre, cómo pedir una página, clave para elegirla en Ajustes y tipo.
const row = (test, extra, type) => addons().flatMap(a => a.manifest.catalogs.filter(c => (!type || c.type === type) && test(extras(c))).map(c =>
  [c.name ? `${c.name} · ${a.manifest.name}` : a.manifest.name, async page => { page = page || 1;
    if (page > 1 && !extras(c).some(e => e.name === 'skip')) return [];
    const ex = page > 1 ? { ...extra, skip: (page - 1) * 100 } : extra; return ((await get(a, 'catalog', c.type, c.id, ex)).metas || []).map(item);
  }, `${a.manifest.id}/${c.type}/${c.id}`, KIND[c.type] || c.type]));
export const rows = type => row(x => !x.some(e => e.isRequired), undefined, type);
export const searchRows = q => row(x => x.some(e => e.name === 'search') && !x.some(e => e.isRequired && e.name !== 'search'), { search: q });

export async function meta(type, id) {
  for (const a of addons().filter(a => supports(a.manifest, 'meta', type, id))) {
    try {
      const m = (await get(a, 'meta', type, id)).meta; if (!m) continue;
      const vids = (m.videos || []).map(v => ({ id: v.id, season: v.season ?? 1, episode: v.episode ?? v.number, title: v.title || v.name, overview: v.overview || v.description, thumbnail: v.thumbnail, released: (v.released || '').slice(0, 10) }));
      const ns = [...new Set(vids.map(v => v.season))].sort((x, y) => (x || 999) - (y || 999));
      return { ...item(m), id, type, streamId: m.behaviorHints?.defaultVideoId || id, genres: (m.genres || []).slice(0, 3), runtime: m.runtime || '', rating: m.imdbRating || '',
        seasons: vids.length ? ns.map(n => ({ n, name: n ? 'Temporada ' + n : 'Especiales', count: vids.filter(v => v.season === n).length })) : null,
        loadSeason: async n => vids.filter(v => v.season === n).sort((x, y) => x.episode - y.episode) };
    } catch { /* prueba el siguiente */ }
  }
  return null;
}
// El logotipo no se guardaba en los addons instalados antes: se pide una vez.
export async function logos() { let some = false; const l = await Promise.all(addons().map(async a => { if (a.manifest.logo !== undefined) return a; try { const { data } = await json(a.url); some = true; return { ...a, manifest: { ...a.manifest, logo: data.logo || '' } }; } catch { return a; } })); if (some) await setSecret('addons', l); }
export const streamAddons = (type, id) => addons().filter(a => supports(a.manifest, 'stream', type, id));
// Las fuentes de un título se guardan diez minutos: volver atrás y entrar no repite la consulta.
const kept = new Map();
export async function streams(a, type, id) {
  const k = [a.url, type, id].join(' '), old = kept.get(k);
  if (old && Date.now() - old.at < 6e5) return old.list;
  const list = (await get(a, 'stream', type, id)).streams || [];
  if (list.some(s => s.url)) { if (kept.size > 60) kept.clear(); kept.set(k, { at: Date.now(), list }); }
  return list;
}
export async function subtitles(type, id) {
  const r = await Promise.allSettled(addons().filter(a => supports(a.manifest, 'subtitles', type, id)).map(a => get(a, 'subtitles', type, id)));
  return r.flatMap(x => x.status === 'fulfilled' ? x.value.subtitles || [] : []);
}
