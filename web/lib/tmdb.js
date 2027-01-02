import { json } from './http.js';
import { secret, kid, pref } from './store.js';
const img = (p, s) => p ? 'https://image.tmdb.org/t/p/' + s + p : null;

// Lo que ya se ha pedido hace poco no se vuelve a pedir: así volver a una pantalla o a una temporada es inmediato.
const asked = new Map(), FRESH = 600000;
export function api(path, params, key) {
  if (key) return ask(path, params, key); const k = secret('tmdb').slice(-6) + path + JSON.stringify(params || ''), old = asked.get(k); if (old && Date.now() - old.at < FRESH) return old.got;
  const got = ask(path, params); asked.delete(k); asked.set(k, { at: Date.now(), got }); got.catch(() => { if (asked.get(k)?.got === got) asked.delete(k); }); if (asked.size > 150) asked.delete(asked.keys().next().value); return got;
}
async function ask(path, params = {}, key = secret('tmdb')) {
  const q = new URLSearchParams({ language: 'es-ES', ...params }), headers = { Accept: 'application/json' };
  if (key.length > 60) headers.Authorization = 'Bearer ' + key; else q.set('api_key', key);
  const { status, data } = await json(`https://api.themoviedb.org/3${path}?${q}`, { headers });
  if (status === 401) throw new Error('TMDB no acepta esa clave.');
  if (status >= 400) throw new Error('TMDB: ' + (data.status_message || status));
  return data;
}
const score = n => n ? n.toFixed(1).replace('.', ',') : '';
const genreIds = x => x.genre_ids || (x.genres || []).map(g => g.id);
// kinds y anime: para quitar de las filas los géneros que no interesan.
const item = (x, type) => ({ kinds: genreIds(x), anime: genreIds(x).includes(16) && x.original_language === 'ja', type: type || (x.media_type === 'tv' ? 'series' : x.media_type), id: 'tmdb:' + x.id, title: x.title || x.name, rating: score(x.vote_average),
  year: (x.release_date || x.first_air_date || '').slice(0, 4), poster: img(x.poster_path, 'w342'), background: img(x.backdrop_path, 'w1280'), thumb: img(x.backdrop_path, 'w500'), overview: x.overview, date: x.release_date || x.first_air_date || '' });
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
  const d = await api(path, params), full = d.results || [], raw = full.filter(x => type || ['movie', 'tv'].includes(x.media_type)), out = await screen(raw.map(x => item(x, type)));
  out.last = raw.length < 20; out.full = full; out.pages = Math.min(500, d.total_pages || 1); return out;
};

export const GENRES = {
  movie: [[28, 'Acción'], [35, 'Comedia'], [18, 'Drama'], [878, 'Ciencia ficción'], [53, 'Suspense'], [27, 'Terror'], [16, 'Animación'], [99, 'Documental'], [10751, 'Familia']],
  series: [[10759, 'Acción y aventura'], [35, 'Comedia'], [18, 'Drama'], [10765, 'Ciencia ficción y fantasía'], [80, 'Crimen'], [9648, 'Misterio'], [16, 'Animación'], [99, 'Documental']],
};
const KIDS = { movie: [[10751, 'Para toda la familia'], [16, 'Animación'], [12, 'Aventuras'], [35, 'Comedias'], [14, 'Fantasía']], series: [[10762, 'Series infantiles'], [16, 'Series de animación'], [10751, 'Series para toda la familia']] };
export const genres = type => (kid() ? KIDS : GENRES)[type] || [];
export const genre = (type, id, page = 1, more = {}) => list('/discover/' + (type === 'series' ? 'tv' : 'movie'), type, { with_genres: id, sort_by: 'popularity.desc', 'vote_count.gte': kid() ? 30 : 80, page,
  ...(kid() && type !== 'series' ? { certification_country: 'US', certification: kid() > 7 ? 'G|PG|PG-13' : 'G|PG' } : {}), ...more });
// Todas las categorías que se pueden poner en Inicio.
export const ALL = {
  movie: [...GENRES.movie, [12, 'Aventura'], [80, 'Crimen'], [14, 'Fantasía'], [36, 'Historia'], [10402, 'Música'], [9648, 'Misterio'], [10749, 'Romance'], [10752, 'Bélica'], [37, 'Oeste'], [10770, 'Película de TV']],
  series: [...GENRES.series, [10751, 'Familia'], [10762, 'Infantil'], [10764, 'Reality'], [10768, 'Guerra y política'], [10766, 'Telenovela'], [10767, 'Entrevistas'], [37, 'Oeste']],
};
// ---------- géneros que no interesan ----------
// Clave, nombre, números de TMDB y cómo los llaman los addons.
export const KINDS = [['anime', 'Anime', [], /anime/i], ['anim', 'Animación', [16], /animaci|animation/i], ['terror', 'Terror', [27], /terror|horror/i], ['accion', 'Acción', [28, 10759], /^acci|^action/i], ['aventura', 'Aventura', [12], /aventura|adventure/i], ['comedia', 'Comedia', [35], /comedia|comedy/i], ['drama', 'Drama', [18], /^drama/i], ['romance', 'Romance', [10749], /romance|romántic/i],
  ['suspense', 'Suspense', [53], /suspense|thriller/i], ['crimen', 'Crimen', [80], /crimen|crime/i], ['misterio', 'Misterio', [9648], /misterio|mystery/i], ['scifi', 'Ciencia ficción', [878, 10765], /ficci|sci-?fi|science/i], ['fantasia', 'Fantasía', [14], /fantas/i], ['infantil', 'Infantil y familia', [10751, 10762], /famil|infantil|kids/i], ['musica', 'Música', [10402], /m[uú]sic/i],
  ['historia', 'Historia', [36], /histor/i], ['guerra', 'Guerra', [10752, 10768], /guerra|b[eé]lic|^war/i], ['oeste', 'Oeste', [37], /oeste|western/i], ['docu', 'Documentales', [99], /documenta/i], ['reality', 'Realities y concursos', [10764], /reality/i], ['novela', 'Telenovelas', [10766], /telenovela|soap/i], ['talk', 'Entrevistas', [10767], /talk|entrevista/i]];
const off = () => KINDS.filter(([k]) => pref('off.' + k, false));
// but: el género que se ha abierto a propósito no se quita de su propia página.
export const wanted = (t, but) => { const o = off(); return !o.length || !o.some(([k, , ids, say]) => k === 'anime' ? t.anime || (t.kinds || []).some(g => typeof g === 'string' && say.test(g)) : (t.kinds || []).some(g => typeof g === 'string' ? say.test(g) : ids.includes(g) && g !== but)); };
// Los géneros de un título que se pueden quitar, para ofrecerlos desde su menú.
export const kindsOf = t => KINDS.filter(([k, , ids, say]) => k === 'anime' ? t.anime || (t.kinds || []).some(g => typeof g === 'string' && say.test(g)) : (t.kinds || []).some(g => typeof g === 'string' ? say.test(g) : ids.includes(g)));
export const offNames = () => off().map(x => x[1]);
const without = but => { const o = off(), ids = o.flatMap(x => x[2]).filter(g => String(g) !== String(but)); return { ...(ids.length ? { without_genres: ids.join(',') } : {}), ...(o.some(x => x[0] === 'anime') ? { without_keywords: 210024 } : {}) }; };

// ---------- Películas y Series: filas que cambian en cada visita ----------
export const mix = l => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// De una lista larga, páginas al azar entre las primeras, sin repetir. Cada vez trae unos 40 títulos barajados.
function wander(ask, among) {
  let order = null, cap = among;
  const page = async n => { const l = await ask(n); if (l.pages < cap) cap = l.pages; return l; };
  return async _ => { // recibe el número de página como las demás, pero elige ella
    if (!order) order = mix([...Array(among)].map((_, i) => i + 1)); const out = []; let tries = 0;
    while (out.length < 30 && order.length && tries++ < 5) { order = order.filter(n => n <= cap || cap === among); const two = order.splice(0, 2); const ls = await Promise.all(two.map(n => page(n).catch(e => { if (n === 1) throw e; return []; }))); out.push(...ls.flat()); if (!order.length && !out.length && cap < among) order = [...Array(cap)].map((_, i) => i + 1); order = order.filter(n => n <= cap); }
    return Object.assign(mix(out), { end: !order.length });
  };
}
const find = (type, more) => page => genre(type, more.with_genres || '', page, { ...without(more.with_genres), ...more });
export function varied(type) {
  const tv = type === 'series', y = new Date().getFullYear(), day = tv ? 'first_air_date' : 'primary_release_date', iso = d => d.toLocaleDateString('sv'), now = new Date(), ago = new Date(now - 200 * 86400000), dec = [1980, 1990, 2000, 2010][Math.floor(Math.random() * 4)];
  const row = (name, more, among) => [name, wander(find(type, more), among)];
  const kinds = mix(ALL[type].filter(([id]) => ![10770, 10767, 10766].includes(id) && !off().some(x => x[2].includes(id)))).map(([id, name]) => row(name, { with_genres: id, ...(Math.random() < .35 ? { sort_by: 'vote_count.desc' } : {}) }, 12));
  const extra = mix([row(tv ? 'Series nuevas' : 'Estrenos recientes', { [day + '.gte']: iso(ago), [day + '.lte']: iso(now), 'vote_count.gte': 15 }, 6), row('Para descubrir', { 'vote_average.gte': 7, 'vote_count.gte': 150, 'vote_count.lte': 2500 }, 25),
    row(`De los ${dec < 2000 ? String(dec).slice(2) : dec}`, { [day + '.gte']: dec + '-01-01', [day + '.lte']: (dec + 9) + '-12-31', 'vote_count.gte': 150 }, 15), row('Hechas en España', { with_origin_country: 'ES', 'vote_count.gte': 30 }, 12), tv ? row('Miniseries', { with_type: 2, 'vote_count.gte': 60 }, 12) : row('Cortas, de hora y media', { 'with_runtime.lte': 95, 'with_runtime.gte': 65, 'vote_count.gte': 300 }, 15)]);
  const out = [row('Populares', {}, 5), row('Mejor valoradas', { sort_by: 'vote_average.desc', 'vote_count.gte': tv ? 400 : 1500 }, 12)]; kinds.forEach((k, i) => { if (i % 3 === 0 && extra.length) out.push(extra.pop()); out.push(k); }); return [...out, ...extra];
}
// El final de la página: todo mezclado, para seguir bajando.
export const wall = type => wander(find(type, { 'vote_count.gte': 60 }), 80);

// ---------- sagas ----------
// Número en TMDB, nombre y cómo reconocerla. Si el número no es el suyo, se busca por el nombre.
const SAGAS = [[10, 'Star Wars'], [1241, 'Harry Potter'], [119, 'El señor de los anillos', 'anillos|rings'], [121938, 'El hobbit', 'hobbit'], [645, 'James Bond', 'bond|007'], [9485, 'Fast & Furious', 'fast|todo gas'], [87359, 'Misión: Imposible', 'misi|mission'], [84, 'Indiana Jones'], [264, 'Regreso al futuro', 'futuro|future'], [2344, 'Matrix'], [328, 'Parque Jurásico', 'jur'], [10194, 'Toy Story'], [2150, 'Shrek'], [8354, 'Ice Age', 'ice age|hielo'], [295, 'Piratas del Caribe', 'pirat'], [131635, 'Los juegos del hambre', 'hambre|hunger'], [33514, 'Crepúsculo', 'crep|twilight'], [404609, 'John Wick'], [230, 'El padrino', 'padrino|godfather'], [528, 'Terminator'], [8091, 'Alien'], [1570, 'La jungla de cristal', 'jungla|die hard'], [1575, 'Rocky'], [553717, 'Creed'], [5039, 'Rambo'], [31562, 'Bourne'], [8650, 'Transformers'], [86311, 'Los Vengadores', 'vengador|avenger'], [131292, 'Iron Man'], [131295, 'Capitán América', 'capit|captain'], [131296, 'Thor'], [284433, 'Guardianes de la galaxia', 'guardi'], [263, 'El caballero oscuro', 'oscuro|dark knight'], [748, 'X-Men'], [556, 'Spider-Man', 'spider'], [448150, 'Deadpool'], [86066, 'Gru, mi villano favorito', 'gru|villano|despicable'], [77816, 'Kung Fu Panda'], [89137, 'Cómo entrenar a tu dragón', 'drag'], [87118, 'Cars'], [14740, 'Madagascar'], [386382, 'Frozen'], [137697, 'Buscando a Nemo', 'nemo'], [468222, 'Los Increíbles', 'incre'], [656, 'Saw'], [313086, 'Expediente Warren', 'warren|conjuring'], [2602, 'Scream'], [228446, 'Insidious'], [8581, 'Pesadilla en Elm Street', 'elm'], [91361, 'Halloween'], [173710, 'El planeta de los simios', 'simios|apes'], [304, "Ocean's Eleven", 'ocean'], [86055, 'Men in Black', 'men in black|hombres de negro'], [8945, 'Mad Max'], [135483, 'Venganza', 'venganza|taken'], [945, 'Arma letal', 'arma|lethal'], [9888, 'Solo en casa', 'casa|home alone'], [85943, 'Noche en el museo', 'museo|museum'], [2980, 'Cazafantasmas', 'cazafantasmas|ghostbusters'], [1733, 'La momia', 'momia|mummy'], [2806, 'American Pie'], [86119, 'Resacón en Las Vegas', 'resac|hangover'], [420, 'Las crónicas de Narnia', 'narnia'], [87096, 'Avatar'], [726871, 'Dune'], [722961, 'Puñales por la espalda', 'puñales|knives'], [1565, '28 días después', '28'], [17255, 'Resident Evil'], [256322, 'The Purge', 'purga|purge'], [295130, 'El corredor del laberinto', 'laberinto|maze'], [283579, 'Divergente', 'diverg'], [126125, 'Los mercenarios', 'mercenari|expendables'], [352789, 'The Equalizer', 'equalizer|protector'], [623911, 'Torrente']];
const plainName = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), isIt = (d, [, name, say]) => say ? new RegExp(say.normalize('NFD').replace(/[\u0300-\u036f]/g, '')).test(plainName(d?.name)) : plainName(d?.name).includes(plainName(name));
export const sagas = () => kid() ? [] : SAGAS.map(x => ({ id: x[0], name: x[1], row: x }));
export const sagaTitle = n => String(n || '').replace(/\s*[-–:(]*\s*(la\s+)?(colecci[oó]n|collection|saga)\)?\s*$/i, '').trim();
let sagaKept = null;
// La imagen y el número bueno de cada saga se guardan un mes.
export async function sagaCard(x) {
  if (!sagaKept) try { sagaKept = JSON.parse(localStorage.getItem('nemo.sagacards')) || {}; } catch { sagaKept = {}; }
  const old = sagaKept[x.id]; if (old && Date.now() - old.at < 30 * 86400000) return old;
  let d = await api('/collection/' + x.id).catch(() => null); if (!isIt(d, x.row)) { const l = (await api('/search/collection', { query: x.name })).results || [], hit = l.find(c => isIt(c, x.row) && c.backdrop_path) || l.find(c => isIt(c, x.row)); d = hit ? await api('/collection/' + hit.id) : null; }
  const v = d ? { at: Date.now(), id: d.id, n: (d.parts || []).length, thumb: img(d.backdrop_path || d.poster_path, 'w500'), background: img(d.backdrop_path, 'w1280'), overview: d.overview || '' } : { at: Date.now(), id: 0 };
  sagaKept[x.id] = v; try { localStorage.setItem('nemo.sagacards', JSON.stringify(sagaKept)); } catch { /* sin sitio */ } return v;
}
export const findSagas = async q => ((await api('/search/collection', { query: q })).results || []).filter(c => c.backdrop_path || c.poster_path).map(c => ({ id: c.id, name: sagaTitle(c.name), thumb: img(c.backdrop_path || c.poster_path, 'w500'), background: img(c.backdrop_path, 'w1280'), overview: c.overview || '' }));
// Sagas por nombre: primero las conocidas por cómo se llaman aquí, y después las que dé TMDB. Delante, las que empiezan por lo escrito.
export async function searchSagas(q) {
  const w = plainName(q).trim(); if (kid() || w.length < 2) return []; const known = w.length > 2 ? sagas().filter(x => plainName(x.name).includes(w)).slice(0, 6) : [];
  const [near, far] = await Promise.all([Promise.all(known.map(x => sagaCard(x).then(v => v.id ? { ...v, name: x.name } : null, () => null))), findSagas(q).catch(e => { if (!known.length) throw e; return []; })]);
  const seen = new Set(), rank = x => { const n = plainName(x.name); return n === w ? 0 : n.startsWith(w) ? 1 : n.includes(w) ? 2 : 3; };
  return [...near.filter(Boolean), ...far].filter(x => !seen.has(x.id) && seen.add(x.id)).map((x, i) => [x, rank(x), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]).slice(0, 20);
}
export const face = async id => { const d = await api('/person/' + Number(id)); return d?.name ? { id: d.id, name: d.name, photo: img(d.profile_path, 'w185') || '' } : null; };
export async function saga(id) { const d = await api('/collection/' + Number(id)); return { id: d.id, poster: img(d.poster_path, 'w342'), thumb: img(d.backdrop_path || d.poster_path, 'w500'), name: sagaTitle(d.name), overview: d.overview || '', background: img(d.backdrop_path, 'w1280'), movies: await screen((d.parts || []).sort((a, b) => (a.release_date || '9').localeCompare(b.release_date || '9')).map(x => item(x, 'movie'))) }; }
export const trending = (type, page = 1, span = 'week') => kid() ? genre(type || 'movie', type === 'series' ? 10762 : 10751, page) : list(`/trending/${type === 'series' ? 'tv' : type === 'movie' ? 'movie' : 'all'}/${span}`, type, { page });
export const top10 = async () => (await trending('', 1, 'day')).slice(0, 10);
export const similar = (t, page = 1) => list(`/${t.type === 'series' ? 'tv' : 'movie'}/${t.id.slice(5)}/recommendations`, t.type, { page });
export const byId = async (type, n) => item(await api(`/${type === 'series' ? 'tv' : 'movie'}/${n}`), type);
// ¿Qué vemos?: por tipo, categoría y duración.
export const pickSome = (type, id, max, page = 1, { era, note } = {}) => genre(type, id || '', page, { 'vote_average.gte': note || 6, 'vote_count.gte': era?.[0] >= 2015 ? 80 : 200, ...(era ? { [type === 'series' ? 'first_air_date.gte' : 'primary_release_date.gte']: era[0] + '-01-01', [type === 'series' ? 'first_air_date.lte' : 'primary_release_date.lte']: era[1] + '-12-31' } : {}), ...(id ? {} : { with_genres: '' }), ...(max && type === 'movie' ? { 'with_runtime.lte': max, 'with_runtime.gte': 60 } : {}) });
const logos = new Map(); // logotipo de un título, para las tarjetas horizontales
export function logoOf(t) {
  if (!/^tmdb:\d+$/.test(t.id)) return Promise.resolve(null);
  if (!logos.has(t.type + t.id)) logos.set(t.type + t.id, api(`/${t.type === 'series' ? 'tv' : 'movie'}/${t.id.slice(5)}/images`, { language: '', include_image_language: 'es,en' }).then(d => { const l = ['es', 'en'].map(x => (d.logos || []).find(y => y.iso_639_1 === x && !y.file_path.endsWith('.svg'))).find(Boolean); return l ? img(l.file_path, 'w300') : null; }).catch(() => { logos.delete(t.type + t.id); return null; }));
  return logos.get(t.type + t.id);
}
export async function person(id) {
  const d = await api('/person/' + id, { append_to_response: 'combined_credits' }), seen = new Set(), all = [...(d.combined_credits?.cast || []), ...(d.combined_credits?.crew || []).filter(x => x.job === 'Director')].filter(x => ['movie', 'tv'].includes(x.media_type) && x.poster_path && !(x.genre_ids || []).some(g => g === 10767 || g === 10763) && !seen.has(x.media_type + x.id) && seen.add(x.media_type + x.id)).sort((a, b) => b.vote_count - a.vote_count).slice(0, 100);
  return { name: d.name, photo: img(d.profile_path, 'w185'), items: await screen(all.map(x => item(x))) };
}
export function rows(type, seen) {
  if (kid()) {
    const of = t => KIDS[t].map(([id, name]) => [name, p => genre(t, id, p)]);
    if (type) return of(type);
    const [m, s] = [of('movie'), of('series')];
    return [seen && ['Porque viste ' + seen.title, p => similar(seen, p)], m[0], s[0], m[1], m[2], s[1], ['Las mejor valoradas', p => genre('movie', 10751, p, { sort_by: 'vote_average.desc', 'vote_count.gte': 1000 })], m[3], m[4]].filter(Boolean);
  }
  if (type) return [['Populares', page => list(type === 'series' ? '/tv/popular' : '/movie/popular', type, { page })], ['Mejor valoradas', page => list(type === 'series' ? '/tv/top_rated' : '/movie/top_rated', type, { page })],
    ...GENRES[type].map(([id, name]) => [name, p => genre(type, id, p)])];
  return [
    seen && ['Porque viste ' + seen.title, p => similar(seen, p)],
    ['Tendencias de la semana', p => trending('', p), 'trend'],
    ['Películas populares', page => list('/movie/popular', 'movie', { region: 'ES', page }), 'pmovie'],
    ['Series populares', page => list('/tv/popular', 'series', { page }), 'pseries'],
    ['Películas mejor valoradas', page => list('/movie/top_rated', 'movie', { page }), 'tmovie'],
    ['Series mejor valoradas', page => list('/tv/top_rated', 'series', { page }), 'tseries'],
  ].filter(Boolean);
}
// Con dos páginas se llena la pantalla; mientras se escribe basta con la primera.
export async function search(q, more) {
  const l = await Promise.all((more ? [1, 2] : [1]).map(page => list('/search/multi', null, { query: q, page }))), seen = new Set();
  const out = l.flat().filter(t => !seen.has(t.type + t.id) && seen.add(t.type + t.id));
  return Object.assign(out, cast(l.flatMap(x => x.full), q));
}
// Las personas que salen al buscar. star: a quien se busca, si está claro; top: si van antes que los títulos.
export function cast(full, q) {
  const words = plainText(q).split(/\s+/).filter(Boolean), same = n => plainText(n).trim() === words.join(' '), fits = n => { const w = plainText(n).split(/[\s-]+/); return words.length > 0 && words.every(x => w.some(y => y.startsWith(x))); };
  const all = full.map((x, i) => ({ x, i })).filter(({ x, i }, n, a) => x.media_type === 'person' && (x.profile_path || same(x.name)) && fits(x.name) && a.findIndex(y => y.x.media_type === 'person' && y.x.id === x.id) === n);
  const star = all.find(({ x, i }) => i === 0 && words.join('').length > 3) || all.find(({ x }) => words.length > 1 && same(x.name));
  return { people: all.slice(0, 12).map(({ x }) => ({ id: x.id, name: x.name, photo: img(x.profile_path, 'w185'), role: x.known_for_department === 'Directing' ? 'Dirección' : x.known_for_department === 'Acting' ? (x.gender === 1 ? 'Actriz' : x.gender === 2 ? 'Actor' : 'Reparto') : '' })), star: star?.x.id || null, top: all.some(({ i }) => i < 3) };
}

// ---------- universos: todo lo de una saga o un estudio ----------
// Se buscan por su nombre en TMDB. studio: productoras; saga: colecciones de películas; title: títulos que lo contengan. min: edad del perfil infantil.
export const WORLDS = [
  { id: 'marvel', name: 'Marvel', studio: ['Marvel Studios'], tv: ['Marvel Studios', 'Marvel Television'], min: 12 }, { id: 'star-wars', name: 'Star Wars', saga: ['Star Wars'], title: ['Star Wars'], tv: ['Lucasfilm Ltd.', 'Lucasfilm'], min: 7 },
  { id: 'pixar', name: 'Pixar', studio: ['Pixar'], tv: ['Pixar'], min: 7 }, { id: 'disney', name: 'Disney', studio: ['Walt Disney Pictures', 'Walt Disney Animation Studios'], tv: ['Walt Disney Television Animation', 'Disney Television Animation'], min: 7 },
  { id: 'dc', name: 'DC', studio: ['DC Studios', 'DC Films', 'DC Entertainment'], tv: ['DC Studios', 'DC Entertainment'], min: 12 }, { id: 'harry-potter', name: 'Harry Potter', saga: ['Harry Potter', 'Fantastic Beasts'], title: ['Harry Potter'], min: 7 },
  { id: 'anillos', name: 'El Señor de los Anillos', saga: ['The Lord of the Rings', 'The Hobbit'], title: ['Lord of the Rings', 'Señor de los Anillos'], min: 12 }, { id: 'jurassic', name: 'Jurassic Park', saga: ['Jurassic Park'], title: ['Jurassic'], min: 12 },
  { id: 'dreamworks', name: 'DreamWorks', studio: ['DreamWorks Animation'], tv: ['DreamWorks Animation Television', 'DreamWorks Animation'], min: 7 }, { id: 'ghibli', name: 'Studio Ghibli', studio: ['Studio Ghibli'], min: 7 },
  { id: 'fast', name: 'Fast & Furious', saga: ['The Fast and the Furious'], min: 13 }, { id: 'bond', name: 'James Bond', saga: ['James Bond'], min: 13 },
  // Estos empiezan apagados: se encienden en Ajustes › Inicio › Universos.
  ...[['piratas', 'Piratas del Caribe', 'Pirates of the Caribbean', 12], ['indiana', 'Indiana Jones', 'Indiana Jones', 12], ['hambre', 'Los juegos del hambre', 'The Hunger Games', 12], ['transformers', 'Transformers', 'Transformers', 12], ['gru', 'Gru y los Minions', 'Despicable Me', 7], ['matrix', 'Matrix', 'The Matrix', 16], ['mision', 'Misión: Imposible', 'Mission: Impossible', 13], ['wick', 'John Wick', 'John Wick', 18], ['alien', 'Alien', 'Alien', 18], ['rocky', 'Rocky', 'Rocky', 13]].map(([id, name, saga, min]) => ({ id, name, saga: [saga], min, extra: true }))];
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
export const forget = () => { cache.clear(); asked.clear(); }; // al cambiar de perfil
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
  const people = (d.credits?.cast || []).slice(0, 24).map(c => ({ id: c.id, name: c.name, role: c.character || '', photo: img(c.profile_path, 'w185') })), saga = d.belongs_to_collection;
  const day = s => { const x = new Date(s + 'T12:00'); return !s || isNaN(x) ? '' : x.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }); }, lang = c => { try { const n = new Intl.DisplayNames('es', { type: 'language' }).of(c); return n[0].toUpperCase() + n.slice(1); } catch { return c || ''; } };
  const es = (tv ? d.content_ratings : d.release_dates)?.results?.find(x => x.iso_3166_1 === 'ES');
  const age = es && (tv ? es.rating : es.release_dates.map(x => x.certification).find(Boolean)) || '';
  const real = seasons?.filter(s => s.season_number).length;
  return { ...item(d, type), streamId: sid, genres: d.genres.map(g => (ALL[type].find(([id]) => id === g.id) || [0, g.name])[1]).slice(0, 2), age: /^\d+$/.test(age) ? age + '+' : age,
    runtime: tv ? (real ? `${real} temporada${real > 1 ? 's' : ''}` : '') : time(d.runtime), logo: logo ? img(logo.file_path, 'w500') : null, trailer: clip?.key || null, imdb: d.external_ids?.imdb_id || '', people, clips: [clip, ...(d.videos?.results || []).filter(v => v.site === 'YouTube' && v !== clip && ['Trailer', 'Teaser', 'Clip', 'Featurette', 'Behind the Scenes'].includes(v.type))].filter(Boolean).slice(0, 12).map(v => ({ key: v.key, name: v.name, type: v.type })),
    studios: [...(d.networks || []), ...(d.production_companies || [])].slice(0, 10).map(c => ({ name: c.name, logo: img(c.logo_path, 'w185') })),
    details: [['Título original', d.original_title || d.original_name], ['Estado', { Released: 'Estrenada', Ended: 'Terminada', 'Returning Series': 'En emisión', 'In Production': 'En producción', 'Post Production': 'En posproducción', Planned: 'Prevista', Canceled: 'Cancelada', Cancelled: 'Cancelada' }[d.status] || ''], [tv ? 'Primera emisión' : 'Estreno', day(tv ? d.first_air_date : d.release_date)], ['Último episodio', tv ? day(d.last_air_date) : ''], ['Duración', tv ? '' : time(d.runtime)], ['Temporadas', tv ? String(real || '') : ''], ['Episodios', tv ? String(d.number_of_episodes || '') : ''], ['Idioma original', lang(d.original_language)], ['Países', (d.production_countries || []).map(c => { try { return new Intl.DisplayNames('es', { type: 'region' }).of(c.iso_3166_1); } catch { return c.name; } }).join(', ')], ['Categorías', d.genres.map(g => g.name).join(', ')], ['Nota de TMDB', d.vote_count ? `${score(d.vote_average)} (${d.vote_count.toLocaleString('es-ES')} votos)` : '']].filter(([, v]) => v),
    saga: saga ? { id: saga.id, name: saga.name, load: async () => screen(((await api('/collection/' + saga.id)).parts || []).sort((a, b) => (a.release_date || '9').localeCompare(b.release_date || '9')).map(x => item(x, 'movie'))) } : null,
    cast: (d.credits?.cast || []).slice(0, 4).map(c => c.name), by: tv ? (d.created_by || []).map(c => c.name).slice(0, 2) : (d.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name).slice(0, 2),
    similar: await screen((d.recommendations?.results || []).slice(0, kid() ? 12 : 40).map(x => item(x, type))),
    seasons: seasons && seasons.map(s => ({ n: s.season_number, name: s.name, count: s.episode_count })).sort((a, b) => (a.n || 999) - (b.n || 999)),
    loadSeason: async s => (await api(`/tv/${n}/season/${s}`)).episodes.map(e => ({ id: `${sid}:${s}:${e.episode_number}`,
      season: s, episode: e.episode_number, title: e.name, overview: e.overview, thumbnail: img(e.still_path, 'w300'), released: e.air_date, rating: e.vote_count ? score(e.vote_average) : '' })) };
}
