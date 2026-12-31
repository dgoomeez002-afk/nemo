import { json } from './http.js';
import { secret, kid } from './store.js';
const img = (p, s) => p ? 'https://image.tmdb.org/t/p/' + s + p : null;

export async function api(path, params = {}, key = secret('tmdb')) {
  const q = new URLSearchParams({ language: 'es-ES', ...params }), headers = { Accept: 'application/json' };
  if (key.length > 60) headers.Authorization = 'Bearer ' + key; else q.set('api_key', key);
  const { status, data } = await json(`https://api.themoviedb.org/3${path}?${q}`, { headers });
  if (status === 401) throw new Error('TMDB no acepta esa clave.');
  if (status >= 400) throw new Error('TMDB: ' + (data.status_message || status));
  return data;
}
const score = n => n ? n.toFixed(1).replace('.', ',') : '';
const item = (x, type) => ({ type: type || (x.media_type === 'tv' ? 'series' : x.media_type), id: 'tmdb:' + x.id, title: x.title || x.name, rating: score(x.vote_average),
  year: (x.release_date || x.first_air_date || '').slice(0, 4), poster: img(x.poster_path, 'w342'), background: img(x.backdrop_path, 'w1280'), thumb: img(x.backdrop_path, 'w500'), overview: x.overview });
// ---------- perfil infantil: solo pasa lo que tiene edad conocida y dentro del límite ----------
const US = { G: 0, PG: 7, 'PG-13': 12, R: 17, 'NC-17': 18, 'TV-Y': 0, 'TV-Y7': 7, 'TV-Y7-FV': 7, 'TV-G': 0, 'TV-PG': 10, 'TV-14': 14, 'TV-MA': 18 };
const spain = s => /^\d+/.test(s) ? parseInt(s, 10) : /^(A|AI|A\/I|TP|T|APTA)$/.test(s) ? 0 : /^X$/.test(s) ? 18 : null;
// Con varias calificaciones manda la más alta. Sin ninguna, null.
export function ageOf(results) {
  const all = (results || []).flatMap(r => (r.release_dates ? r.release_dates.map(x => x.certification) : [r.rating]).map(s => String(s || '').trim().toUpperCase()).map(s => r.iso_3166_1 === 'ES' ? spain(s) : r.iso_3166_1 === 'US' ? US[s] ?? null : null)).filter(n => n != null);
  return all.length ? Math.max(...all) : null;
}
let ages = null;
const known = () => { if (!ages) try { ages = JSON.parse(localStorage.getItem('nemo.ages')) || {}; } catch { ages = {}; } return ages; };
export async function allowed(t) {
  const max = kid(); if (!max) return true;
  const n = /^tmdb:(\d+)$/.exec(t.id)?.[1], k = (t.type === 'series' ? 's' : 'm') + n; if (!n) return false;
  if (!(k in known())) {
    try { ages[k] = ageOf((await api(t.type === 'series' ? `/tv/${n}/content_ratings` : `/movie/${n}/release_dates`)).results) ?? 99; } catch { return false; }
    try { const all = Object.entries(ages); if (all.length > 3000) ages = Object.fromEntries(all.slice(-2000)); localStorage.setItem('nemo.ages', JSON.stringify(ages)); } catch { /* sin sitio */ }
  }
  return ages[k] <= max;
}
async function screen(items) { if (!kid()) return items; const ok = await Promise.all(items.map(allowed)); return items.filter((_, i) => ok[i]); }
const list = async (path, type, params) => {
  const raw = ((await api(path, params)).results || []).filter(x => type || ['movie', 'tv'].includes(x.media_type)), out = await screen(raw.map(x => item(x, type)));
  out.last = raw.length < 20; return out;
};

export const GENRES = {
  movie: [[28, 'Acción'], [35, 'Comedia'], [18, 'Drama'], [878, 'Ciencia ficción'], [53, 'Suspense'], [27, 'Terror'], [16, 'Animación'], [99, 'Documental'], [10751, 'Familia']],
  series: [[10759, 'Acción y aventura'], [35, 'Comedia'], [18, 'Drama'], [10765, 'Ciencia ficción y fantasía'], [80, 'Crimen'], [9648, 'Misterio'], [16, 'Animación'], [99, 'Documental']],
};
const KIDS = { movie: [[10751, 'Para toda la familia'], [16, 'Animación'], [12, 'Aventuras'], [35, 'Comedias'], [14, 'Fantasía']], series: [[10762, 'Series infantiles'], [16, 'Series de animación'], [10751, 'Series para toda la familia']] };
export const genres = type => (kid() ? KIDS : GENRES)[type] || [];
export const genre = (type, id, page = 1, more = {}) => list('/discover/' + (type === 'series' ? 'tv' : 'movie'), type, { with_genres: id, sort_by: 'popularity.desc', 'vote_count.gte': kid() ? 30 : 80, page,
  ...(kid() && type !== 'series' ? { certification_country: 'US', certification: kid() > 7 ? 'G|PG|PG-13' : 'G|PG' } : {}), ...more });
export const trending = type => kid() ? genre(type || 'movie', type === 'series' ? 10762 : 10751) : list(`/trending/${type === 'series' ? 'tv' : type === 'movie' ? 'movie' : 'all'}/week`, type);
export const similar = t => list(`/${t.type === 'series' ? 'tv' : 'movie'}/${t.id.slice(5)}/recommendations`, t.type);
export function rows(type, seen) {
  if (kid()) {
    const of = t => KIDS[t].map(([id, name]) => [name, () => genre(t, id)]);
    if (type) return of(type);
    const [m, s] = [of('movie'), of('series')];
    return [seen && ['Porque viste ' + seen.title, () => similar(seen)], m[0], s[0], m[1], m[2], s[1], ['Las mejor valoradas', () => genre('movie', 10751, 1, { sort_by: 'vote_average.desc', 'vote_count.gte': 1000 })], m[3], m[4]].filter(Boolean);
  }
  if (type) return [['Populares', () => list(type === 'series' ? '/tv/popular' : '/movie/popular', type)], ['Mejor valoradas', () => list(type === 'series' ? '/tv/top_rated' : '/movie/top_rated', type)],
    ...GENRES[type].map(([id, name]) => [name, () => genre(type, id)])];
  return [
    seen && ['Porque viste ' + seen.title, () => similar(seen)],
    ['Tendencias de la semana', () => trending()],
    ['Películas populares', () => list('/movie/popular', 'movie', { region: 'ES' })],
    ['Series populares', () => list('/tv/popular', 'series')],
    ['Películas mejor valoradas', () => list('/movie/top_rated', 'movie')],
    ['Series mejor valoradas', () => list('/tv/top_rated', 'series')],
  ].filter(Boolean);
}
// Con dos páginas se llena la pantalla; mientras se escribe basta con la primera.
export async function search(q, more) {
  const l = await Promise.all((more ? [1, 2] : [1]).map(page => list('/search/multi', null, { query: q, page }))), seen = new Set();
  return l.flat().filter(t => !seen.has(t.type + t.id) && seen.add(t.type + t.id));
}

// ---------- universos: todo lo de una saga o un estudio ----------
// Se buscan por su nombre en TMDB. studio: productoras; saga: colecciones de películas; title: títulos que lo contengan. min: edad del perfil infantil.
export const WORLDS = [
  { id: 'marvel', name: 'Marvel', studio: ['Marvel Studios'], tv: ['Marvel Studios', 'Marvel Television'], min: 12 }, { id: 'star-wars', name: 'Star Wars', saga: ['Star Wars'], title: ['Star Wars'], tv: ['Lucasfilm Ltd.', 'Lucasfilm'], min: 7 },
  { id: 'pixar', name: 'Pixar', studio: ['Pixar'], tv: ['Pixar'], min: 7 }, { id: 'disney', name: 'Disney', studio: ['Walt Disney Pictures', 'Walt Disney Animation Studios'], tv: ['Walt Disney Television Animation', 'Disney Television Animation'], min: 7 },
  { id: 'dc', name: 'DC', studio: ['DC Studios', 'DC Films', 'DC Entertainment'], tv: ['DC Studios', 'DC Entertainment'], min: 12 }, { id: 'harry-potter', name: 'Harry Potter', saga: ['Harry Potter', 'Fantastic Beasts'], title: ['Harry Potter'], min: 7 },
  { id: 'anillos', name: 'El Señor de los Anillos', saga: ['The Lord of the Rings', 'The Hobbit'], title: ['Lord of the Rings', 'Señor de los Anillos'], min: 12 }, { id: 'jurassic', name: 'Jurassic Park', saga: ['Jurassic Park'], title: ['Jurassic'], min: 12 },
  { id: 'dreamworks', name: 'DreamWorks', studio: ['DreamWorks Animation'], tv: ['DreamWorks Animation Television', 'DreamWorks Animation'], min: 7 }, { id: 'ghibli', name: 'Studio Ghibli', studio: ['Studio Ghibli'], min: 7 },
  { id: 'fast', name: 'Fast & Furious', saga: ['The Fast and the Furious'], min: 13 }, { id: 'bond', name: 'James Bond', saga: ['James Bond'], min: 13 }];
export const worlds = () => WORLDS.filter(w => !kid() || w.min <= kid());
const plainText = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const matches = (results, name, end = '') => { const n = plainText(name), same = results.filter(x => plainText(x.name) === n + end); return (same.length ? same : end ? results.filter(x => plainText(x.name).startsWith(n + ' ')).slice(0, 1) : []).map(x => x.id).slice(0, 5); };
let places = null;
const found = () => { if (!places) try { places = JSON.parse(localStorage.getItem('nemo.worlds')) || {}; } catch { places = {}; } return places; };
const store = () => { try { localStorage.setItem('nemo.worlds', JSON.stringify(places)); } catch { /* sin sitio */ } };
async function idsOf(kind, names) {
  const out = [];
  for (const name of names || []) {
    const k = kind + ':' + name; let v = found()[k];
    if (!v || Date.now() - v.at > 30 * 864e5) { v = { at: Date.now(), ids: matches((await api('/search/' + kind, { query: name, language: 'en-US' })).results || [], name, kind === 'collection' ? ' collection' : '') }; places[k] = v; store(); }
    out.push(...v.ids);
  }
  return [...new Set(out)];
}
const pages = async (n, f) => (await Promise.all(Array.from({ length: n }, (_, i) => f(i + 1).catch(e => { if (!i) throw e; return []; })))).flat();
const unique = l => { const seen = new Set(); return l.filter(t => !seen.has(t.type + t.id) && seen.add(t.type + t.id)); };
export async function world(id, brief) {
  const w = WORLDS.find(x => x.id === id); if (!w) return null;
  const studio = async (type, names, n) => { const ids = await idsOf('company', names); return ids.length ? pages(n, page => list('/discover/' + (type === 'series' ? 'tv' : 'movie'), type, { with_companies: ids.join('|'), sort_by: 'popularity.desc', 'vote_count.gte': 10, page })) : []; };
  const sagas = async () => (await Promise.all((await idsOf('collection', w.saga)).map(async n => (await api('/collection/' + n)).parts || []))).flat().filter(x => x.release_date).sort((a, b) => a.release_date.localeCompare(b.release_date)).map(x => item(x, 'movie'));
  if (brief) return (w.studio ? await studio('movie', w.studio, 1) : await screen(await sagas())).filter(t => t.background);
  const named = async () => (await Promise.all((w.title || []).map(async q => ((await api('/search/multi', { query: q })).results || []).filter(x => ['movie', 'tv'].includes(x.media_type) && x.vote_count >= 50 && [x.title, x.name, x.original_title, x.original_name].some(s => plainText(s).includes(plainText(q))))))).flat().map(x => item(x));
  const [a, b, c, d] = await Promise.all([sagas().then(screen), studio('movie', w.studio, 4), named().then(screen), studio('series', w.tv, 2)]);
  const all = unique([...a, ...b, ...c, ...d]);
  return { name: w.name, movies: all.filter(t => t.type === 'movie'), series: all.filter(t => t.type === 'series') };
}
// Imagen de fondo de cada universo: la de su película más conocida. Se guarda una semana.
export async function worldArt(id) {
  const k = 'art:' + id + ':' + kid(), v = found()[k]; if (v && Date.now() - v.at < 7 * 864e5) return v;
  const t = (await world(id, true))[0]; if (!t) return null;
  places[k] = { at: Date.now(), background: t.background, thumb: t.thumb }; store(); return places[k];
}
// Último episodio emitido de cada serie, si es de este mes y no se ha abierto.
const aired = new Map();
export async function fresh(shows, opened) {
  const out = await Promise.all(shows.map(async t => {
    try {
      let x = aired.get(t.id);
      if (!x || Date.now() - x.at > 3 * 3600e3) { const d = await api('/tv/' + t.id.slice(5), { append_to_response: 'external_ids' }); x = { at: Date.now(), e: d.last_episode_to_air, sid: d.external_ids?.imdb_id || t.id }; aired.set(t.id, x); }
      const e = x.e, days = e ? (Date.now() - Date.parse(e.air_date)) / 864e5 : -1; if (!e?.season_number || !(days >= 0 && days <= 30)) return null;
      const label = `T${e.season_number} E${e.episode_number}`; if (opened(t.id, label) || !await allowed(t)) return null;
      return { ...t, label, date: e.air_date, vid: `${x.sid}:${e.season_number}:${e.episode_number}` };
    } catch { return null; }
  }));
  return out.filter(Boolean).sort((a, b) => b.date.localeCompare(a.date));
}
const cache = new Map();
export const forget = () => cache.clear(); // al cambiar de perfil
export function meta(type, id) {
  const k = type + id;
  if (!cache.has(k)) {
    if (cache.size > 80) cache.delete(cache.keys().next().value);
    cache.set(k, load(type, id).catch(e => { cache.delete(k); throw e; }));
  }
  return cache.get(k);
}
const time = m => !m ? '' : m < 60 ? m + ' min' : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
async function load(type, id) {
  if (id.startsWith('tt')) {
    const f = await api('/find/' + id, { external_source: 'imdb_id' });
    const hit = (type === 'series' ? f.tv_results : f.movie_results)[0];
    if (!hit) return null;
    id = 'tmdb:' + hit.id;
  }
  const n = id.slice(5), tv = type === 'series';
  const d = await api(`/${tv ? 'tv' : 'movie'}/${n}`, { append_to_response: 'external_ids,images,videos,credits,recommendations,' + (tv ? 'content_ratings' : 'release_dates'),
    include_image_language: 'es,en,null', include_video_language: 'es,en' });
  const sid = d.external_ids?.imdb_id || id, seasons = tv ? d.seasons.filter(s => s.episode_count) : null;
  const logos = d.images?.logos || [], logo = ['es', 'en'].map(l => logos.find(x => x.iso_639_1 === l && !x.file_path.endsWith('.svg'))).find(Boolean);
  const clips = (d.videos?.results || []).filter(v => v.site === 'YouTube' && v.type === 'Trailer'), clip = clips.find(v => v.iso_639_1 === 'es') || clips[0];
  const es = (tv ? d.content_ratings : d.release_dates)?.results?.find(x => x.iso_3166_1 === 'ES');
  const age = es && (tv ? es.rating : es.release_dates.map(x => x.certification).find(Boolean)) || '';
  const real = seasons?.filter(s => s.season_number).length;
  return { ...item(d, type), streamId: sid, genres: d.genres.map(g => g.name).slice(0, 2), age: /^\d+$/.test(age) ? age + '+' : age,
    runtime: tv ? (real ? `${real} temporada${real > 1 ? 's' : ''}` : '') : time(d.runtime), logo: logo ? img(logo.file_path, 'w500') : null, trailer: clip?.key || null,
    cast: (d.credits?.cast || []).slice(0, 4).map(c => c.name), by: tv ? (d.created_by || []).map(c => c.name).slice(0, 2) : (d.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).slice(0, 2),
    similar: await screen((d.recommendations?.results || []).slice(0, kid() ? 12 : 40).map(x => item(x, type))),
    seasons: seasons && seasons.map(s => ({ n: s.season_number, name: s.name, count: s.episode_count })).sort((a, b) => (a.n || 999) - (b.n || 999)),
    loadSeason: async s => (await api(`/tv/${n}/season/${s}`)).episodes.map(e => ({ id: `${sid}:${s}:${e.episode_number}`,
      season: s, episode: e.episode_number, title: e.name, overview: e.overview, thumbnail: img(e.still_path, 'w300'), released: e.air_date })) };
}
