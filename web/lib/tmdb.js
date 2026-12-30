import { json } from './http.js';
import { secret } from './store.js';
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
const list = (path, type, params) => api(path, params).then(d => (d.results || []).filter(x => type || ['movie', 'tv'].includes(x.media_type)).map(x => item(x, type)));

export const GENRES = {
  movie: [[28, 'Acción'], [35, 'Comedia'], [18, 'Drama'], [878, 'Ciencia ficción'], [53, 'Suspense'], [27, 'Terror'], [16, 'Animación'], [99, 'Documental'], [10751, 'Familia']],
  series: [[10759, 'Acción y aventura'], [35, 'Comedia'], [18, 'Drama'], [10765, 'Ciencia ficción y fantasía'], [80, 'Crimen'], [9648, 'Misterio'], [16, 'Animación'], [99, 'Documental']],
};
export const genre = (type, id, page = 1) => list('/discover/' + (type === 'series' ? 'tv' : 'movie'), type, { with_genres: id, sort_by: 'popularity.desc', 'vote_count.gte': 80, page });
export const trending = type => list(`/trending/${type === 'series' ? 'tv' : type === 'movie' ? 'movie' : 'all'}/week`, type);
export const similar = t => list(`/${t.type === 'series' ? 'tv' : 'movie'}/${t.id.slice(5)}/recommendations`, t.type);
export function rows(type, seen) {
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
export const search = q => list('/search/multi', null, { query: q });

const cache = new Map();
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
    similar: (d.recommendations?.results || []).map(x => item(x, type)),
    seasons: seasons && seasons.map(s => ({ n: s.season_number, name: s.name })).sort((a, b) => (a.n || 999) - (b.n || 999)),
    loadSeason: async s => (await api(`/tv/${n}/season/${s}`)).episodes.map(e => ({ id: `${sid}:${s}:${e.episode_number}`,
      season: s, episode: e.episode_number, title: e.name, overview: e.overview, thumbnail: img(e.still_path, 'w300'), released: e.air_date })) };
}
export const external = (type, id) => api(`/${type === 'series' ? 'tv' : 'movie'}/${id.slice(5)}/external_ids`).then(d => d.imdb_id);
