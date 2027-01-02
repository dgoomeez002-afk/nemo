// Por dónde vas, entre aparatos, a través de tu cuenta de Trakt. Solo películas y episodios del catálogo, y solo en el perfil que lo tenga encendido.
import { NetError } from './http.js';
import * as store from './store.js';
import * as trakt from './trakt.js';
import { meta } from './tmdb.js';
import { lists } from './synclists.js';

const KEY = 'nemo.trakt', CAP = 79.5; // desde el 80 %, Trakt da el vídeo por visto y deja de guardar el punto
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* sin sitio */ } };
const change = f => { const o = read(); o.q = o.q || {}; f(o); write(o); };
export const on = () => trakt.linked() && trakt.owner() === store.profile().id;
export const last = () => read().last || 0;
export const reset = () => { sent.clear(); ended.clear(); try { localStorage.removeItem(KEY); } catch { /* da igual */ } };

// ---------- de Nemo a Trakt ----------
export const idsOf = id => { const m = /^tmdb:(\d+)$/.exec(id || ''); return m ? { tmdb: Number(m[1]) } : /^tt\d+$/.test(id || '') ? { imdb: id } : null; };
export const partOf = key => { const m = /:(\d+):(\d+)$/.exec(key || ''); return m ? { season: Number(m[1]), number: Number(m[2]) } : null; };
export const pctOf = x => x.done ? 100 : Math.round(Math.min(CAP, x.pos / x.dur * 100) * 1000) / 1000;
// Lo que se envía de un vídeo, o null si no es del catálogo.
export function bodyOf(x) {
  const ids = idsOf(x.id), ep = partOf(x.key); if (!ids) return null;
  if (x.type === 'movie') return { movie: { ids } };
  return x.type === 'series' && ep ? { show: { ids }, episode: ep } : null;
}
export function seenBody(type, id, vids) {
  const ids = idsOf(id); if (!ids) return null; if (type === 'movie') return { movies: [{ ids }] };
  const by = new Map(); for (const p of vids.map(partOf).filter(Boolean)) by.set(p.season, [...(by.get(p.season) || []), { number: p.number }]);
  return by.size ? { shows: [{ ids, seasons: [...by].map(([number, episodes]) => ({ number, episodes })) }] } : null;
}
const sent = new Map(), ended = new Set(); // sent: cuándo y dónde se envió cada vídeo; ended: los ya contados como vistos
// Llega con cada guardado, cada 10 segundos. Se envía al pausar, al cerrar, al terminar y cada dos minutos.
function note(x) {
  if (!on() || !bodyOf(x)) return;
  if (x.done) { if (ended.has(x.key)) return; ended.add(x.key); } else ended.delete(x.key);
  const pct = pctOf(x); if (pct < 1) return;
  const old = sent.get(x.key) || { at: Date.now(), seen: -1, pos: -1 }; sent.set(x.key, { ...old, seen: x.pos });
  change(o => { o.q[x.key] = { op: 'play', key: x.key, type: x.type, id: x.id, pct }; });
  if (x.done || (x.pos === old.seen && x.pos !== old.pos) || Date.now() - old.at > 120000) { sent.set(x.key, { at: Date.now(), seen: x.pos, pos: x.pos }); flush(); }
}
// Quitado de «Seguir viendo», o empezar de cero.
export function gone(x) { if (on() && x && bodyOf(x)) { change(o => { o.q[x.key] = { op: 'gone', key: x.key, type: x.type, id: x.id }; }); flush(); } }
export function seen(type, id, vids, yes) {
  if (!on() || !seenBody(type, id, vids)) return;
  change(o => { o.q['seen:' + id + ':' + (vids.length > 1 ? 'varios:' + Date.now() : vids[0])] = { op: 'seen', type, id, vids, yes }; }); flush();
}

let chain = Promise.resolve(), paused = 0; const pause = ms => new Promise(r => setTimeout(r, ms));
const line = f => chain = chain.then(f, f);
const fine = s => s >= 200 && s < 300;
const same = (r, x) => { const e = partOf(x.key), t = r.show || r.movie, i = idsOf(x.id); return (r.type === 'movie') === (x.type === 'movie') && !!t && (i.tmdb ? t.ids?.tmdb === i.tmdb : t.ids?.imdb === i.imdb) && (x.type === 'movie' || (r.episode?.season === e?.season && r.episode?.number === e?.number)); };
const playback = async () => { const r = await trakt.call('/sync/playback?limit=100&extended=full', { auth: true }); if (r.status !== 200 || !Array.isArray(r.data)) throw new Error(trakt.why(r.status)); return r.data; };
async function push(x) {
  if (x.op === 'gone' || (x.op === 'seen' && x.yes)) for (const key of x.vids || [x.key]) { const r = (await cachedPlayback()).find(r => same(r, { ...x, key })); if (r) { await trakt.call('/sync/playback/' + Number(r.id), { auth: true, method: 'DELETE' }); await pause(1100); } }
  if (x.op === 'gone') return 204;
  const r = x.op === 'seen' ? await trakt.call(x.yes ? '/sync/history' : '/sync/history/remove', { auth: true, body: seenBody(x.type, x.id, x.vids) }) : await trakt.call(x.pct === 100 ? '/scrobble/stop' : '/scrobble/pause', { auth: true, body: { ...bodyOf(x), progress: x.pct } });
  return r.status;
}
let list = null; const cachedPlayback = async () => { if (!list || Date.now() - list.at > 15000) list = { at: Date.now(), l: await playback() }; return list.l; };
// Sin conexión, o si Trakt pide esperar, lo pendiente se queda apuntado para la próxima vez.
export const flush = () => line(async () => {
  if (!on() || Date.now() < paused) return;
  for (const [k, x] of Object.entries(read().q || {})) {
    let s; try { s = await push(x); } catch (e) { if (!(e instanceof NetError)) paused = Date.now() + 60000; return; }
    if (s === 429 || s >= 500 || s === 401) { paused = Date.now() + 60000; return; }
    change(o => { if (JSON.stringify(o.q[k]) === JSON.stringify(x)) delete o.q[k]; });
    if (x.op === 'play' && x.pct < 100 && fine(s)) store.patchProgress(x.key, { tr: 1 });
    await pause(1100); // Trakt admite un cambio por segundo
  }
});

// ---------- de Trakt a Nemo ----------
// Decide qué cambia aquí con lo que hay en Trakt. Gana lo más reciente; lo enviado desde aquí no se pisa a sí mismo.
export function plan(remote, local, { watched = new Map(), busy = {}, now = Date.now(), full = true } = {}) {
  const take = [], hide = [], used = new Set();
  for (const r of remote) {
    const t = r.movie || r.show, type = r.movie ? 'movie' : 'series', at = Date.parse(r.paused_at), n = t?.ids?.tmdb; if (!n || !(at > 0) || !(r.progress > 0 && r.progress < 100)) continue;
    const id = 'tmdb:' + n, part = r.episode ? `:${r.episode.season}:${r.episode.number}` : '', mine = local.find(x => x.type === type && (x.id === id || (t.ids.imdb && x.id === t.ids.imdb)) && (type === 'movie' || x.key.endsWith(part)));
    if (mine) used.add(mine.key);
    if ((watched.get(type + id + part) || 0) > at) continue;
    if (mine && (busy[mine.key] || mine.at >= at || (!mine.done && Math.abs(Math.min(CAP, mine.pos / mine.dur * 100) - r.progress) < .6))) continue;
    take.push({ type, id, part, at, pct: r.progress, mine, mins: (r.episode || r.movie)?.runtime || t.runtime || 0 });
  }
  // Lo que estaba en Trakt y ya no está se ha terminado o quitado en otro aparato.
  if (full) for (const x of local) if (x.tr && !x.done && !x.hidden && !used.has(x.key) && !busy[x.key] && now - x.at > 10 * 60000 && now - x.at < 150 * 86400000) hide.push(x.key);
  return { take, hide, fresh: local.filter(x => !x.tr && !x.done && !x.hidden && !used.has(x.key) && !busy[x.key] && bodyOf(x) && pctOf(x) >= 1) };
}
async function history(since) {
  const out = new Map(); // tipo+id+episodio: cuándo se vio
  for (let p = 1; p <= 20; p++) {
    const r = await trakt.call(`/sync/history?limit=100&page=${p}` + (since ? '&start_at=' + new Date(since).toISOString() : ''), { auth: true }); if (r.status !== 200 || !Array.isArray(r.data)) throw new Error(trakt.why(r.status));
    let news = 0; for (const x of r.data) { const t = x.movie || x.show, n = t?.ids?.tmdb; if (!n) continue; const k = (x.movie ? 'movie' : 'series') + 'tmdb:' + n + (x.episode ? `:${x.episode.season}:${x.episode.number}` : ''), at = Date.parse(x.watched_at) || 0; if (!out.has(k)) { news++; out.set(k, { at, id: 'tmdb:' + n, vid: x.movie ? 'tmdb:' + n : `${t.ids.imdb || 'tmdb:' + n}:${x.episode.season}:${x.episode.number}` }); } }
    if (!r.data.length || !news) break;
  }
  return out;
}
// La primera vez se sube lo que ya estaba marcado como visto aquí y no está en Trakt, con la fecha de su estreno.
async function upSeen(hist) {
  const have = new Set(hist.keys()), movies = [], shows = new Map();
  for (const [id, key] of store.allSeen()) {
    const ids = idsOf(id), ep = partOf(key); if (!ids) continue;
    if (!ep) { if (!have.has('movie' + id)) movies.push({ ids, watched_at: 'released' }); continue; }
    if (have.has(`series${id}:${ep.season}:${ep.number}`)) continue; const s = shows.get(id) || new Map(); shows.set(id, s); s.set(ep.season, [...(s.get(ep.season) || []), { number: ep.number, watched_at: 'released' }]);
  }
  const all = [...shows].map(([id, s]) => ({ ids: idsOf(id), seasons: [...s].map(([number, episodes]) => ({ number, episodes })) }));
  for (let i = 0; i < Math.max(movies.length, all.length); i += 50) { const r = await trakt.call('/sync/history', { auth: true, body: { movies: movies.slice(i, i + 50), shows: all.slice(i, i + 50) } }); if (!fine(r.status)) throw new Error(trakt.why(r.status)); await pause(1100); }
}
const label = p => { const [, s, e] = p.split(':'); return `T${s} E${e}`; };
let busyPull = null, pulled = 0, changed = () => {};
export function pull(force) {
  if (!on() || busyPull || (!force && Date.now() - pulled < 20000) || document.querySelector('.player')) return busyPull || Promise.resolve(false);
  const who = store.profile().id, here = () => on() && store.profile().id === who && !document.querySelector('.player'); pulled = Date.now();
  return busyPull = flush().then(() => line(async () => {
    if (!here()) return false;
    const began = Date.now(), before = read(), act = (await trakt.call('/sync/last_activities', { auth: true })).data || {}, mark = [act.movies?.watched_at, act.episodes?.watched_at].join(),
      hist = !before.up || !act.movies || mark !== before.mark ? await history(0) : new Map(), remote = await playback(); if (!here()) return false;
    const old = store.stamp(), busy = read().q || {};
    store.addSeen([...hist.values()].filter(x => !Object.values(busy).some(b => b.op === 'seen' && !b.yes && b.vids.includes(x.vid))).map(x => [x.id, x.vid]));
    const { take, hide, fresh } = plan(remote, store.entries(), { watched: new Map([...hist].map(([k, x]) => [k, x.at])), busy, full: remote.length < 100 }), put = [];
    for (const t of take.sort((a, b) => b.at - a.at).slice(0, 25)) {
      let x = t.mine; const point = d => ({ pct: t.pct, pos: Math.max(6, d * t.pct / 100), dur: d, at: t.at, done: false, hidden: false, tr: 1, est: t.mine?.dur && !t.mine.est ? 0 : 1 }); // est: la duración es la oficial, no la del archivo
      if (!x) {
        const m = await meta(t.type, t.id).catch(() => null); if (!m?.streamId) continue;
        const vid = m.streamId + t.part; let sub = m.year || 'Película';
        if (t.part) { const [, s, e] = t.part.split(':').map(Number), ep = (await m.loadSeason(s).catch(() => [])).find(v => v.episode === e); sub = label(t.part) + (ep?.title ? ' · ' + ep.title : ''); }
        x = { type: m.type, id: m.id, title: m.title, year: m.year, poster: m.poster, background: m.background, thumb: m.thumb, sub, key: vid, hash: `#/t/${m.type}/${encodeURIComponent(m.id)}` + (t.part ? '/' + encodeURIComponent(vid) : '') };
      }
      put.push({ ...x, ...point(x.dur || (t.mins || 45) * 60) });
    }
    if (!here()) return false;
    store.mergeProgress(put, hide); change(o => { o.last = began; if (!before.last) for (const x of fresh.slice(0, 20).reverse()) o.q[x.key] = { op: 'play', key: x.key, type: x.type, id: x.id, pct: pctOf(x) }; });
    if (!before.last && fresh.length) setTimeout(flush, 0);
    if (!before.up) await upSeen(hist);
    change(o => { o.up = 1; o.mark = mark; }); const moved = store.stamp() !== old;
    const state = read().lists || {}, news = await lists(state, here).finally(() => { if (on() && store.profile().id === who) change(o => { o.lists = state; }); });
    if (moved || news) changed(put.map(x => x.id), news); return true;
  })).finally(() => { busyPull = null; });
}
let failed = ''; export const error = () => failed;
const quiet = () => { pull().then(() => { if (pulled) failed = ''; }, e => { failed = e.message; }); };
// Al cambiar una lista se espera un momento, por si se cambian varias cosas seguidas.
let soonT = 0; const later = () => { clearTimeout(soonT); if (on()) soonT = setTimeout(() => pull(true).then(() => { failed = ''; }, e => { failed = e.message; }), 4000); };
export const soon = quiet;
export function start(onchange) {
  changed = onchange; addEventListener('nemo:saved', e => note(e.detail)); addEventListener('nemo:lists', later);
  let was = false; new MutationObserver(() => { const now = document.documentElement.classList.contains('playing'); if (was && !now) flush(); was = now; }).observe(document.documentElement, { attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else quiet(); }); addEventListener('online', quiet); setInterval(() => { if (!document.hidden) quiet(); }, 300000);
}
