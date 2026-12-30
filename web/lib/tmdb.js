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
const item = (x, type) => ({ type: type || (x.media_type === 'tv' ? 'series' : x.media_type), id: 'tmdb:' + x.id, title: x.title || x.name,
  year: (x.release_date || x.first_air_date || '').slice(0, 4), poster: img(x.poster_path, 'w342'), background: img(x.backdrop_path, 'w1280'), overview: x.overview });
const list = (path, type, params) => api(path, params).then(d => d.results.filter(x => type || ['movie', 'tv'].includes(x.media_type)).map(x => item(x, type)));

export const rows = () => [
  ['Tendencias de la semana', () => list('/trending/all/week')],
  ['Películas populares', () => list('/movie/popular', 'movie', { region: 'ES' })],
  ['Series populares', () => list('/tv/popular', 'series')],
  ['Películas mejor valoradas', () => list('/movie/top_rated', 'movie')],
];
export const search = q => list('/search/multi', null, { query: q });

export async function meta(type, id) {
  if (id.startsWith('tt')) {
    const f = await api('/find/' + id, { external_source: 'imdb_id' });
    const hit = (type === 'series' ? f.tv_results : f.movie_results)[0];
    if (!hit) return null;
    id = 'tmdb:' + hit.id;
  }
  const n = id.slice(5), tv = type === 'series';
  const d = await api(`/${tv ? 'tv' : 'movie'}/${n}`, { append_to_response: 'external_ids' });
  const sid = d.external_ids?.imdb_id || id;
  return { ...item(d, type), streamId: sid, genres: d.genres.map(g => g.name).slice(0, 3),
    runtime: d.runtime ? d.runtime + ' min' : '', rating: d.vote_average ? d.vote_average.toFixed(1).replace('.', ',') : '',
    seasons: tv ? d.seasons.filter(s => s.episode_count).map(s => ({ n: s.season_number, name: s.name })).sort((a, b) => (a.n || 999) - (b.n || 999)) : null,
    loadSeason: async s => (await api(`/tv/${n}/season/${s}`)).episodes.map(e => ({ id: `${sid}:${s}:${e.episode_number}`,
      season: s, episode: e.episode_number, title: e.name, overview: e.overview, thumbnail: img(e.still_path, 'w300'), released: e.air_date })) };
}
