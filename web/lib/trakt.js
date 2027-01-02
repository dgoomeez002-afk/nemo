// Trakt: recomendaciones, lo más visto del mes y comentarios. Cada persona crea su propia aplicación gratuita en trakt.tv y pega sus dos claves.
import { http } from './http.js';
import { secret, setSecret, kid } from './store.js';
import { byId } from './tmdb.js';
const API = 'https://api.trakt.tv', OOB = 'urn:ietf:wg:oauth:2.0:oob';
const mine = () => secret('trakt') || {};
export const ready = () => !!mine().id && !kid();
export const linked = () => !!mine().token && !kid();
export async function call(path, { body, auth, method, id = mine().id } = {}) {
  const headers = { 'Content-Type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': id };
  if (auth) headers.Authorization = 'Bearer ' + await token();
  const r = await http(API + path, { method: method || (body ? 'POST' : 'GET'), headers, ...(body ? { text: JSON.stringify(body) } : {}) }); let data = null; try { data = JSON.parse(r.text); } catch { /* sin contenido */ }
  return { status: r.status, data };
}
export const why = n => n === 401 || n === 403 ? 'Trakt no acepta esas claves.' : n === 429 ? 'Trakt pide esperar un momento.' : `Trakt: error ${n}.`;
// El perfil que sincroniza por dónde va. La cuenta es común a todos los perfiles del aparato.
export const owner = () => mine().who ?? null;
export const setOwner = who => setSecret('trakt', { ...mine(), who });
let renewing = null;
async function token() {
  const t = mine(); if (Date.now() < t.until - 6e4) return t.token;
  renewing = renewing || call('/oauth/token', { body: { refresh_token: t.refresh, client_id: t.id, client_secret: t.secret, redirect_uri: OOB, grant_type: 'refresh_token' } }).then(async ({ status, data }) => {
    if (status === 200 && data?.access_token) { await keep(data); return data.access_token; }
    if (status === 400 || status === 401) await setSecret('trakt', { id: t.id, secret: t.secret, who: t.who }); throw new Error('Vuelve a conectar Trakt en Ajustes.');
  }).finally(() => { renewing = null; });
  return renewing;
}
const keep = d => setSecret('trakt', { ...mine(), token: d.access_token, refresh: d.refresh_token, until: (d.created_at ? d.created_at * 1000 : Date.now()) + (d.expires_in || 86400) * 1000 });
export async function setKeys(id, code) {
  if (!/^[\w-]{20,}$/.test(id) || !/^[\w-]{20,}$/.test(code)) throw new Error('Copia las dos claves enteras desde trakt.tv.');
  const { status } = await call('/movies/trending?limit=1', { id }); if (status !== 200) throw new Error(why(status));
  forget(); await setSecret('trakt', { id, secret: code });
}
export const drop = () => { forget(); return setSecret('trakt', null); };
export async function ask() { const { status, data } = await call('/oauth/device/code', { body: { client_id: mine().id } }); if (status !== 200 || !data?.device_code) throw new Error(why(status)); return data; }
// Espera a que se confirme el código. alive() dice si aún interesa.
export async function wait(d, alive) {
  const end = Date.now() + d.expires_in * 1000; let gap = (d.interval || 5) * 1000;
  while (Date.now() < end) {
    await new Promise(r => setTimeout(r, gap)); if (!alive()) return false;
    const r = await call('/oauth/device/token', { body: { code: d.device_code, client_id: mine().id, client_secret: mine().secret } }).catch(() => ({ status: 0 }));
    if (r.status === 200 && r.data?.access_token) { await keep(r.data); return true; }
    if (r.status === 429) gap += 1000; else if (r.status === 403 || r.status === 401) throw new Error('La segunda clave (Client Secret) no es correcta.'); else if ([404, 409, 410, 418].includes(r.status)) return false;
  }
  return false;
}
// Trakt no da imágenes: las fichas se piden a TMDB, y las listas se guardan una hora.
const kept = new Map(); export const forget = () => kept.clear();
async function ids(k, paths, auth) {
  const old = kept.get(k); if (old && Date.now() - old.at < 36e5) return old.mix;
  const all = await Promise.all(paths.map(async ([type, p]) => { const { status, data } = await call(p, { auth }); if (status !== 200 || !Array.isArray(data)) throw new Error(why(status)); return data.map(x => ({ type, id: (x.movie || x.show || x).ids?.tmdb })).filter(x => x.id); }));
  const mix = []; for (let i = 0; i < 100; i++) for (const l of all) if (l[i]) mix.push(l[i]);
  kept.set(k, { at: Date.now(), mix }); return mix;
}
// De 24 en 24: la fila enseña las primeras y «Ver más» sigue por donde iba.
async function lists(k, paths, auth, page) { const l = (await ids(k, paths, auth)).slice((page - 1) * 24, page * 24), key = k + page, old = kept.get(key); if (old && Date.now() - old.at < 36e5) return old.l; const out = (await Promise.all(l.map(x => byId(x.type, x.id).catch(() => null)))).filter(Boolean); kept.set(key, { at: Date.now(), l: out }); return out; }
export const forYou = page => lists('rec', [['movie', '/recommendations/movies?limit=100&ignore_collected=true'], ['series', '/recommendations/shows?limit=100&ignore_collected=true']], true, page || 1);
export const month = page => lists('mes', [['movie', '/movies/watched/monthly?limit=100'], ['series', '/shows/watched/monthly?limit=100']], false, page || 1);
export async function comments(type, imdb) {
  if (!/^tt\d+$/.test(imdb || '')) return []; const { status, data } = await call(`/${type === 'series' ? 'shows' : 'movies'}/${imdb}/comments/likes?limit=12`);
  if (status !== 200 || !Array.isArray(data)) return []; return data.filter(c => c.comment).map(c => ({ who: c.user?.name || c.user?.username || 'Anónimo', text: String(c.comment).slice(0, 1200), spoiler: !!c.spoiler, likes: c.likes || 0, rating: c.user_stats?.rating || c.user_rating || 0, date: String(c.created_at || '').slice(0, 10) }));
}
