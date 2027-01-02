// Favoritos, Ver más tarde y lo que no interesa, entre aparatos: tres listas privadas en la cuenta de Trakt.
import * as store from './store.js';
import * as trakt from './trakt.js';
import { byId, saga, face, KINDS } from './tmdb.js';

const NAMES = { fav: 'Nemo · Favoritos', late: 'Nemo · Ver más tarde', nope: 'Nemo · No me interesa' };
const pause = ms => new Promise(r => setTimeout(r, ms)), fine = s => s >= 200 && s < 300;
// Las sagas, los géneros y el orden de los apartados no caben como elementos de una lista de Trakt: van escritos en su descripción.
export const write = keys => { const of = k => keys.filter(x => x.startsWith(k + '|')).map(x => x.slice(k.length + 1)).sort().join(', '), s = of('saga'), o = of('off'), n = of('orden'); return 'La usa Nemo para que todo salga igual en tus aparatos.' + (s ? ` Sagas: ${s}.` : '') + (o ? ` Sin: ${o}.` : '') + (n ? ` Orden: ${n}.` : ''); };
export const parse = t => { const of = (re, k) => (re.exec(t || '')?.[1] || '').split(',').map(x => x.trim()).filter(Boolean).map(x => k + '|' + x); return [...of(/Sagas: ([\d, ]+)/, 'saga'), ...of(/Sin: ([a-z, ]+)/, 'off'), ...of(/Orden: ([a-z-]+)/, 'orden')]; };
// Se compara con lo que había la última vez: así se distingue lo añadido en un lado de lo quitado en el otro.
export function merge(base, local, remote) {
  const b = new Set(base), l = new Set(local), r = new Set(remote);
  return { push: local.filter(k => !b.has(k) && !r.has(k)), drop: base.filter(k => !l.has(k) && r.has(k)), take: remote.filter(k => !b.has(k) && !l.has(k)), lose: base.filter(k => !r.has(k) && l.has(k)) };
}
const mine = {
  fav: () => [...store.myList().map(x => x.type + '|' + x.id), ...store.people().map(x => 'person|' + x.id), ...store.sagas().filter(x => x.fav).map(x => 'saga|' + x.id), ...KINDS.filter(([k]) => store.pref('off.' + k, false)).map(([k]) => 'off|' + k), ...(store.pref('favs.order', '') ? ['orden|' + store.pref('favs.order', '').replace(/,/g, '-')] : [])],
  late: () => [...store.laterList().map(x => x.type + '|' + x.id), ...store.sagas().filter(x => x.late).map(x => 'saga|' + x.id)],
  nope: () => store.nopes().map(x => x.replace(/^(movie|series)/, '$1|')),
};
const real = k => /^(movie|series)\|(tmdb:\d+|tt\d+)$|^person\|\d+$/.test(k), noted = k => /^(saga|off|orden)\|/.test(k);
function body(keys) {
  const o = { movies: [], shows: [], people: [] }; for (const k of keys) { const [type, id] = k.split('|'), ids = id.startsWith('tt') ? { imdb: id } : { tmdb: Number(id.replace('tmdb:', '')) }; o[{ movie: 'movies', series: 'shows', person: 'people' }[type]].push({ ids }); }
  return o;
}
async function items(id, count) {
  const out = []; for (let p = 1; p <= 30; p++) { const r = await trakt.call(`/users/me/lists/${id}/items?limit=100&page=${p}`, { auth: true }); if (r.status !== 200 || !Array.isArray(r.data)) throw new Error(trakt.why(r.status)); const fresh = r.data.filter(x => !out.some(y => y.id === x.id)); out.push(...fresh); if (!fresh.length || (count ? out.length >= count : r.data.length < 100)) break; } return out;
}
async function fetched(k) {
  const [type, id] = k.split('|');
  if (type === 'person') return face(id); if (type === 'saga') { const s = await saga(id); return s.movies.length ? s : null; }
  const t = await byId(type, id.slice(5)); return t && { type: t.type, id: t.id, title: t.title, year: t.year, poster: t.poster, background: t.background, thumb: t.thumb };
}
async function crowd(list, f) { const out = [], work = [...list.keys()]; await Promise.all([...Array(6)].map(async () => { while (work.length) { const i = work.shift(); out[i] = await f(list[i]).catch(() => null); } })); return out; }

// state: lo guardado de la última vez ({ id, base } por lista). alive: si aún interesa. Devuelve si ha cambiado algo aquí.
export async function lists(state, alive) {
  const r = await trakt.call('/users/me/lists', { auth: true }); if (r.status !== 200 || !Array.isArray(r.data)) throw new Error(trakt.why(r.status)); let changed = false;
  for (const where of Object.keys(NAMES)) {
    let list = r.data.filter(x => x.name === NAMES[where]).sort((a, b) => a.ids.trakt - b.ids.trakt)[0], old = state[where] || {}; const now = () => mine[where]().filter(k => real(k) || noted(k));
    if (!alive()) return changed;
    if (!list) { if (!now().length) { state[where] = {}; continue; }
      const c = await trakt.call('/users/me/lists', { auth: true, body: { name: NAMES[where], description: write(now()), privacy: 'private', display_numbers: false, allow_comments: false } }); await pause(1100);
      if (c.status === 420) throw new Error('Tu cuenta de Trakt no admite más listas. Borra una en trakt.tv y vuelve a probar.'); if (!fine(c.status) || !c.data?.ids) throw new Error(trakt.why(c.status)); list = c.data; old = {}; }
    const id = list.ids.trakt, got = list.item_count === 0 ? [] : await items(id, list.item_count); let base = old.id === id ? old.base || [] : []; if (!alive()) return changed;
    const known = new Set([...now(), ...base]), names = new Map();
    const there = got.map(x => { const type = x.movie ? 'movie' : x.show ? 'series' : x.person ? 'person' : '', o = x.movie || x.show || x.person, n = o?.ids?.tmdb; if (!type || !n) return ''; const k = type + '|' + (type === 'person' ? n : 'tmdb:' + n), tt = type + '|' + o.ids.imdb, key = !known.has(k) && known.has(tt) ? tt : k; names.set(key, x.listed_at || ''); return key; }).filter(Boolean);
    const remote = [...there, ...parse(list.description)];
    if (!there.length && base.filter(real).length > 2) base = base.filter(noted); // se ha vaciado de golpe: antes que borrar todo aquí, se vuelve a llenar
    const { push, drop, take, lose: lost } = merge(base, now(), remote), lose = list.item_count > got.length ? lost.filter(noted) : lost, have = new Set(remote); // si la lista ha llegado a medias, aquí no se quita nada
    for (let i = 0, l = push.filter(real); i < l.length; i += 100) { const part = l.slice(i, i + 100), a = await trakt.call(`/users/me/lists/${id}/items`, { auth: true, body: body(part) }); await pause(1100); if (a.status === 420) throw new Error('Tu cuenta gratuita de Trakt no admite más títulos en la lista.'); if (!fine(a.status)) throw new Error(trakt.why(a.status)); part.forEach(k => have.add(k)); }
    const out = drop.filter(real); if (out.length) { const a = await trakt.call(`/users/me/lists/${id}/items/remove`, { auth: true, body: body(out) }); await pause(1100); if (!fine(a.status)) throw new Error(trakt.why(a.status)); out.forEach(k => have.delete(k)); }
    push.filter(noted).forEach(k => have.add(k)); drop.filter(noted).forEach(k => have.delete(k)); const turn = take.find(k => k.startsWith('orden|')); if (turn) for (const k of [...have]) if (k.startsWith('orden|') && k !== turn) have.delete(k); // solo puede haber un orden
    const text = write([...have]);
    if (text !== list.description && (parse(text).join() !== parse(list.description).join())) { const a = await trakt.call('/users/me/lists/' + id, { auth: true, method: 'PUT', body: { description: text } }); await pause(1100); if (!fine(a.status)) throw new Error(trakt.why(a.status)); }
    // Lo que llega: primero se buscan sus datos, y después se guarda todo de una vez.
    const order = [...take].sort((a, b) => (names.get(b) || '').localeCompare(names.get(a) || '')), data = await crowd(order, k => /^(off|orden)\|/.test(k) || where === 'nope' ? Promise.resolve(true) : fetched(k)); if (!alive()) return changed;
    store.applyLists(where, order.map((k, i) => [k, data[i]]).filter(x => x[1]), lose); if (order.some((k, i) => data[i]) || lose.length) changed = true;
    const here = new Set(now()); state[where] = { id, base: [...have].filter(k => here.has(k)) };
  }
  return changed;
}
