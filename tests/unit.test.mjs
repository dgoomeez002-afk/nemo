import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document = {}; globalThis.location = { href: 'https://x.test/' };
const { cleanUrl, base, path, supports } = await import('../web/lib/addons.js');
const { toVtt, pick } = await import('../web/lib/subs.js');
const { flatten, normalizeInfoHash, flattenMagnetFiles } = await import('../web/lib/alldebrid.js');
test('direcciones de addons', () => {
  assert.equal(cleanUrl(' stremio://a.test/x/manifest.json '), 'https://a.test/x/manifest.json');
  assert.equal(cleanUrl('https://a.test/x/'), 'https://a.test/x/manifest.json');
  assert.throws(() => cleanUrl('javascript:alert(1)')); assert.throws(() => cleanUrl('hola'));
  assert.equal(base('https://a.test/x/manifest.json'), 'https://a.test/x');
  assert.equal(path('stream', 'series', 'tt1:1:2'), '/stream/series/tt1%3A1%3A2.json');
  assert.equal(path('catalog', 'movie', 'c', { search: 'el mar & yo' }), '/catalog/movie/c/search=el%20mar%20%26%20yo.json');
});
test('recursos de addons', () => {
  const m = { types: ['movie'], idPrefixes: ['tt'], resources: ['catalog', { name: 'stream', types: ['series'], idPrefixes: ['kk'] }] };
  assert.ok(supports(m, 'stream', 'series', 'kk1')); assert.ok(!supports(m, 'stream', 'movie', 'kk1')); assert.ok(!supports(m, 'stream', 'series', 'tt1')); assert.ok(supports(m, 'catalog', 'movie'));
});
test('subtítulos', () => {
  assert.equal(toVtt('\uFEFF1\r\n00:00:01,500 --> 00:00:02,000\r\nHola, 1,5'), 'WEBVTT\n\n1\n00:00:01.500 --> 00:00:02.000\nHola, 1,5');
  const p = pick([{ url: 'a', lang: 'eng' }, { url: 'b', lang: 'spa' }, { url: 'b', lang: 'spa' }]); assert.deepEqual(p, [{ url: 'b', lang: 'es' }, { url: 'a', lang: 'eng' }]);
});
test('carpetas de AllDebrid', () => assert.deepEqual(flatten([{ n: 'd', e: [{ n: 'a.mkv', s: 1, l: 'L' }] }]), [{ name: 'a.mkv', size: 1, link: 'L' }]));
test('normalizar infoHash de Stremio', () => {
  const hash = '0123456789abcdef0123456789abcdef01234567';
  assert.equal(normalizeInfoHash(hash), hash);
  assert.equal(normalizeInfoHash('magnet:?xt=urn:btih:' + hash + '&dn=video'), hash);
  assert.equal(normalizeInfoHash('urn:btih:' + hash), hash);
  assert.equal(normalizeInfoHash('no-es-un-hash'), '');
});
test('archivos de torrent conservan el índice original para fileIdx', () => {
  assert.deepEqual(flattenMagnetFiles([
    { n: 'sample.txt', s: 20, l: 'x' },
    { n: 'Pelicula', e: [{ n: 'video.mkv', s: 100, l: 'v' }, { n: 'sub.srt', s: 10, l: 's' }] },
    { n: 'extra.mp4', s: 200, l: 'e' }
  ]), [
    { index: 1, name: 'Pelicula/video.mkv', size: 100, link: 'v' },
    { index: 3, name: 'extra.mp4', size: 200, link: 'e' }
  ]);
});
const { newer } = await import('../web/lib/update.js');
test('versiones', () => { assert.ok(newer('v1.0.10', '1.0.9')); assert.ok(!newer('v1.0.9', '1.0.9')); assert.ok(!newer('v1.0.9', '1.0.10')); assert.ok(newer('v1.1.0', '1.0.99')); assert.ok(!newer('beta', '1.0.1')); });
const { quality } = await import('../web/lib/quality.js');
test('calidad', () => {
  const q = quality({ name: 'X 2160p', description: 'HDR10 Dolby Vision\n🇪🇸 Castellano 5.1 12,5 GB' });
  assert.equal(q.res, '4K'); assert.deepEqual(q.tags, ['Dolby Vision', 'HDR', '5.1', 'Castellano']); assert.equal(q.bytes, 12.5e9);
  assert.equal(quality({ name: 'algo' }).res, ''); assert.equal(quality({ behaviorHints: { filename: 'a.1080p.mkv' } }).res, '1080p');
});
const { parse, parseTidb, fromChapters, mix } = await import('../web/lib/skip.js');
const mk = (...a) => a.map(([t, name]) => ({ t, name }));
test('saltos: capítulos del archivo, versión por duración y prioridad', () => {
  const file = fromChapters(mk([0, 'Previously on'], [40, 'Capítulo 2'], [100, 'Intro'], [160, 'Opening scene'], [1300, 'End Credits']), 1400);
  assert.deepEqual(file, { list: [{ label: 'Saltar resumen', start: 0, end: 40 }, { label: 'Saltar introducción', start: 100, end: 160 }], outro: 1300 });
  const d = { group_duration_ms: 1400000, intro: [{ start_ms: null, end_ms: 61000 }], credits: [{ start_ms: 1310000, end_ms: null }] };
  assert.deepEqual(parseTidb(d, 1405), { list: [{ label: 'Saltar introducción', start: 0, end: 61 }], outro: 1310 }); assert.deepEqual(parseTidb(d, 2600).list, []);
  assert.equal(mix([file, parseTidb(d, 1400)]).list[1].start, 100); assert.equal(mix([{ list: [], outro: null }, parseTidb(d, 1400)]).list[0].end, 61);
});
test('introducciones', () => assert.deepEqual(parse({ intro: { start_sec: 3, end_sec: 60 }, recap: null }), [{ label: 'Saltar introducción', start: 3, end: 60 }]));
const { palette, hsl, hex, contrast } = await import('../web/lib/color.js');
test('colores propios legibles', () => {
  assert.deepEqual(hsl('#ff0000'), [0, 100, 50]); assert.equal(hex(0, 100, 50), '#ff0000');
  const v = c => c.startsWith('#') ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.split(',').map(Number);
  for (const c of ['#000000', '#ffffff', '#0000ff', '#ff0000', '#00ff00', '#7f3fbf', '#ffee00']) { const p = palette(c);
    for (const [a, b] of [['--brass', '--raise'], ['--brass', '--deep'], ['--on', '--brass'], ['--soft', '--raise']]) assert.ok(contrast(v(p[a]), v(p[b])) >= 4.5, `${c} ${a}/${b} ${contrast(v(p[a]), v(p[b]))}`); }
});
const { lines } = await import('../web/lib/update.js');
test('novedades', () => assert.deepEqual(lines('Novedades\n- **Uno**\n\n---\n\nAndroid'), [[false, 'Novedades'], [true, 'Uno']]));
const { cues } = await import('../web/lib/subs.js');
test('subtítulos externos', () => assert.deepEqual(cues('1\n00:00:01,500 --> 00:00:03,000\n<i>Hola</i>\n{\\an8}capitán\n\n2\n01:00:00,000 --> 01:00:01,000\nFin'), [{ a: 1.5, b: 3, s: 'Hola\ncapitán' }, { a: 3600, b: 3601, s: 'Fin' }]));
const { track } = await import('../web/lib/engine.js');
test('nombres de pistas', () => {
  const t = track({ lang: 'spa', label: 'Castellano', mime: 'audio/eac3-joc', ch: 6 }, 0);
  assert.equal(t.name, 'Español'); assert.equal(t.detail, 'Castellano · Dolby Digital+ Atmos · 5.1'); assert.equal(track({ lang: 'und' }, 2).name, 'Pista 3');
});
const { chapters } = await import('../web/lib/chapters.js');
test('capítulos de un MKV', async () => {
  const { readFileSync } = await import('node:fs'), real = new Uint8Array(readFileSync(new URL('capitulos.mkv', import.meta.url))), from = f => async (a, l) => f.subarray(a, a + l);
  assert.deepEqual(await chapters(from(real)), [{ t: 0, name: 'Capítulo 1' }, { t: 12, name: 'El puerto' }, { t: 25, name: 'Capítulo 3' }]);
  assert.deepEqual(await chapters(async () => new Uint8Array(100)), []);
  // Capítulos al final del archivo: se llega por el índice.
  const cat = (...a) => Uint8Array.from(a.flatMap(x => [...x])), num = (v, n) => Uint8Array.from({ length: n }, (_, i) => Math.floor(v / 256 ** (n - 1 - i)) % 256);
  const el = (id, d) => cat(num(id, Math.ceil(id.toString(16).length / 2)), [0x10 | d.length >> 24], num(d.length, 3), d), atom = (t, n) => el(0xB6, cat(el(0x91, num(t * 1e9, 8)), el(0x80, el(0x85, new TextEncoder().encode(n)))));
  const seek = p => el(0x114D9B74, el(0x4DBB, cat(el(0x53AB, num(0x1043A770, 4)), el(0x53AC, num(p, 8))))), gap = el(0xEC, new Uint8Array(400000));
  const file = cat(el(0x1A45DFA3, new Uint8Array(20)), el(0x18538067, cat(seek(seek(0).length + gap.length), gap, el(0x1043A770, el(0x45B9, cat(atom(0, 'Uno'), atom(4000, 'Dos')))))));
  assert.deepEqual(await chapters(from(file)), [{ t: 0, name: 'Uno' }, { t: 4000, name: 'Dos' }]);
});
const { ageOf } = await import('../web/lib/tmdb.js');
test('edad de un título para el perfil infantil', () => {
  const film = (...l) => l.map(([c, ...s]) => ({ iso_3166_1: c, release_dates: s.map(certification => ({ certification })) }));
  assert.equal(ageOf(film(['US', 'G'], ['ES', 'A'])), 0); assert.equal(ageOf(film(['US', 'PG'], ['ES', '', '12'])), 12); // manda la más alta
  assert.equal(ageOf(film(['US', '', 'PG-13'])), 12); assert.equal(ageOf(film(['US', 'R'])), 17); assert.equal(ageOf(film(['ES', '7i'])), 7);
  assert.equal(ageOf(film(['US', 'NR'], ['FR', 'U'])), null); assert.equal(ageOf([]), null); assert.equal(ageOf(undefined), null);
  assert.equal(ageOf([{ iso_3166_1: 'US', rating: 'TV-Y7' }]), 7); assert.equal(ageOf([{ iso_3166_1: 'US', rating: 'TV-MA' }, { iso_3166_1: 'ES', rating: '7' }]), 18);
});
const { encode, decode, tele } = await import('../web/lib/backup.js');
const { checkDump } = await import('../web/lib/store.js');
test('copia de perfiles', async () => {
  const o = { nemo: 1, profiles: [{ id: '', name: 'Ñandú 🐟', face: 'a1', pin: { salt: 's', hash: 'h' } }, { id: 'k1', name: 'Peques', face: 'a2', kid: 7, limit: 60, pin: { hash: 'x' }, extra: 1 }, { id: '../x', name: 'Mal' }],
    data: { '-': { list: [{ id: 'tmdb:1', type: 'movie' }, 'mal'], progress: { a: { pos: 1, dur: 2, at: 3 }, b: { pos: 'x' } }, prefs: { theme: 'rojo', width: 1200, raro: {} } } } };
  const text = await encode(o); assert.match(text, /^g[\w-]+$/); assert.deepEqual(await decode(text), o);
  const c = checkDump(await decode(text)); assert.deepEqual(c.profiles.map(p => p.id), ['', 'k1']); assert.equal(c.profiles[1].pin, undefined); assert.equal(c.profiles[1].limit, 60); assert.equal(c.profiles[1].extra, undefined);
  assert.deepEqual(c.data['-'].prefs, { theme: 'rojo' }); assert.equal(c.data['-'].list.length, 1); assert.deepEqual(Object.keys(c.data['-'].progress), ['a']); assert.deepEqual(c.data.k1.list, []);
  assert.throws(() => checkDump(null)); assert.throws(() => checkDump({ nemo: 1, profiles: [{ id: 'k', kid: 7 }], data: {} })); await assert.rejects(decode('gxxxx'));
  assert.ok(tele('http://192.168.1.40:41234/abcd2345efgh')); assert.ok(tele('http://10.0.0.5:4/abcd2345efgh')); assert.ok(tele('http://172.20.0.5:4/abcd2345efgh'));
  for (const u of ['https://malo.test/abcd2345efgh', 'http://192.168.1.40.malo.test:80/abcd2345efgh', 'http://8.8.8.8:80/abcd2345efgh', 'http://172.40.0.1:4/abcd2345efgh', 'javascript:1']) assert.equal(tele(u), null);
});
const { fit, tracks } = await import('../web/lib/probe.js');
test('qué fuentes puede abrir cada aparato', () => {
  const f = (t, w) => fit({ url: 'https://x.test/v', description: t }, { tv: false, apple: false, hevc: true, ...w }), i = { apple: true };
  assert.equal(f('Peli 1080p WEB-DL AAC x264.mkv'), 0); assert.equal(f('Peli.1080p.DDP5.1.H.264.mkv'), 1); assert.equal(f('Peli AC3 5.1'), 1); assert.equal(f('Peli DTS-HD MA'), 1); assert.equal(f('Peli x265', { hevc: false }), 2);
  assert.equal(f('Peli.DDP5.1.mkv', i), 2); assert.equal(f('Peli.DDP5.1.mp4', i), 0); assert.equal(f('Peli.TrueHD.mp4', i), 1); assert.equal(f('Copia 1080p', i), 0); assert.equal(f('Peli TrueHD mkv', { tv: true }), 0);
  assert.equal(fit({ url: 'https://x.test/a/Peli%201080p.mkv' }, { apple: true, hevc: true }), 2);
});
test('pistas de un MKV', async () => { const l = tracks(new Uint8Array((await import('node:fs')).readFileSync(new URL('./capitulos.mkv', import.meta.url)))); assert.ok(l.length && l.every(t => /^[AV]_/.test(t.codec))); assert.equal(tracks(new Uint8Array(20)), null); });
const { matches } = await import('../web/lib/tmdb.js');
test('universos por su nombre', () => {
  const l = [{ id: 1, name: 'Marvel Studios' }, { id: 2, name: 'Marvel Studios Animation' }, { id: 3, name: 'marvel studios' }]; assert.deepEqual(matches(l, 'Marvel Studios'), [1, 3]); assert.deepEqual(matches(l, 'Pixar'), []);
  const s = [{ id: 9, name: 'Star Wars: Ewoks Collection' }, { id: 10, name: 'Star Wars Collection' }]; assert.deepEqual(matches(s, 'Star Wars', ' collection'), [10]); assert.deepEqual(matches([{ id: 5, name: 'The Hobbit Trilogy' }], 'The Hobbit', ' collection'), [5]);
});
const { daysOf, limitToday } = await import('../web/lib/store.js');
test('horarios del perfil infantil', () => {
  const now = (new Date().getDay() + 6) % 7, days = [60, 60, 60, 60, 60, null, 0];
  assert.deepEqual(daysOf({ kid: 7, limit: 45 }), Array(7).fill(45)); assert.deepEqual(daysOf({ kid: 7 }), Array(7).fill(null)); assert.equal(limitToday({ kid: 7, days }), days[now]); assert.equal(limitToday({ days }), null);
  const c = checkDump({ nemo: 1, profiles: [{ id: '', name: 'D' }, { id: 'k', name: 'P', kid: 7, admin: '', days: [60, null, 0, 5000, 'x', 30.4, 1] }], data: {} }).profiles[1]; assert.deepEqual(c.days, [60, null, 0, null, null, 30, 1]); assert.equal(c.admin, '');
});
test('botón del móvil (web/boton.js)', async () => {
  const { PHONE_MOVIL, TEXTO_BOTON, ENLACE_AYUDA, TEXTO_AYUDA } = await import('../web/boton.js');
  assert.equal(new URL(PHONE_MOVIL).protocol, 'https:', 'PHONE_MOVIL tiene que empezar por https://'); assert.ok(TEXTO_BOTON.trim(), 'TEXTO_BOTON no puede estar vacío');
  assert.equal(new URL(ENLACE_AYUDA).protocol, 'https:', 'ENLACE_AYUDA tiene que empezar por https://'); assert.ok(TEXTO_AYUDA.trim(), 'TEXTO_AYUDA no puede estar vacío');
});
test('buscar actores', async () => {
  const tmdb = await import('../web/lib/tmdb.js');
  const P = (id, name, more = {}) => ({ media_type: 'person', id, name, profile_path: '/x.jpg', known_for_department: 'Acting', gender: 2, ...more }), M = (id, title) => ({ media_type: 'movie', id, title });
  let r = tmdb.cast([P(1, 'Tom Hanks'), M(2, 'Tom Hanks: la película')], 'tom hanks'); assert.equal(r.star, 1); assert.equal(r.top, true); assert.equal(r.people[0].role, 'Actor');
  r = tmdb.cast([P(3, 'Penélope Cruz', { gender: 1 })], 'penelope cr'); assert.equal(r.star, 3); assert.equal(r.people[0].role, 'Actriz');
  r = tmdb.cast([M(1, 'Rocky'), M(2, 'Rocky II'), M(3, 'Rocky III'), P(4, 'Rocky Carroll')], 'rocky'); assert.equal(r.star, null); assert.equal(r.top, false); assert.equal(r.people.length, 1);
  r = tmdb.cast([M(1, 'Matrix'), P(5, 'Keanu Reeves')], 'matrix'); assert.equal(r.people.length, 0);
  r = tmdb.cast([M(1, 'X'), P(6, 'Mario Casas', { profile_path: null })], 'Mario  Casas'); assert.equal(r.star, 6);
});
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
const { plan, pctOf, bodyOf, seenBody } = await import('../web/lib/sync.js');
test('lo que se envía a Trakt', () => {
  assert.equal(pctOf({ pos: 30, dur: 120 }), 25); assert.equal(pctOf({ pos: 85, dur: 100 }), 79.5); assert.equal(pctOf({ pos: 96, dur: 100, done: true }), 100);
  assert.deepEqual(bodyOf({ type: 'movie', id: 'tmdb:5', key: 'tt9' }), { movie: { ids: { tmdb: 5 } } });
  assert.deepEqual(bodyOf({ type: 'series', id: 'tmdb:5', key: 'tt9:2:3' }), { show: { ids: { tmdb: 5 } }, episode: { season: 2, number: 3 } });
  assert.equal(bodyOf({ adLink: 'x', key: 'ad:x' }), null);
  assert.deepEqual(seenBody('series', 'tmdb:5', ['tt9:1:1', 'tt9:1:2', 'tt9:2:1']), { shows: [{ ids: { tmdb: 5 }, seasons: [{ number: 1, episodes: [{ number: 1 }, { number: 2 }] }, { number: 2, episodes: [{ number: 1 }] }] }] });
});
test('qué se trae de Trakt', () => {
  const now = 1e12, iso = ms => new Date(ms).toISOString(), film = (n, progress, at) => ({ type: 'movie', progress, paused_at: iso(at), movie: { ids: { tmdb: n }, runtime: 100 } });
  const x = (n, pos, at, o) => ({ type: 'movie', id: 'tmdb:' + n, key: 'tt' + n, pos, dur: 100, at, ...o });
  assert.equal(plan([film(1, 40, now)], [x(1, 20, now - 9e6)], { now }).take[0].pct, 40); // más reciente en Trakt
  assert.equal(plan([film(1, 40, now - 9e6)], [x(1, 60, now)], { now }).take.length, 0); // más reciente aquí
  assert.equal(plan([film(1, 40, now)], [x(1, 40.2, now - 9000)], { now }).take.length, 0); // lo enviado desde aquí
  assert.equal(plan([film(1, 79.5, now)], [x(1, 90, now - 9000)], { now }).take.length, 0);
  assert.equal(plan([film(2, 40, now - 5000)], [], { now, watched: new Map([['movietmdb:2', now]]) }).take.length, 0); // terminada después
  assert.deepEqual(plan([], [x(3, 50, now - 9e6, { tr: 1 }), x(4, 50, now - 9e6), x(5, 50, now - 1000, { tr: 1 })], { now }).hide, ['tt3']);
  assert.deepEqual(plan([], [x(3, 50, now - 9e6, { tr: 1 })], { now, full: false }).hide, []);
});
const { merge, write: writeNote, parse: parseNote } = await import('../web/lib/synclists.js');
test('listas entre aparatos', () => {
  assert.deepEqual(merge([], ['a', 'b'], ['b', 'c']), { push: ['a'], drop: [], take: ['c'], lose: [] }); // la primera vez se juntan
  assert.deepEqual(merge(['a', 'b'], ['a'], ['a', 'b']), { push: [], drop: ['b'], take: [], lose: [] }); // quitado aquí
  assert.deepEqual(merge(['a', 'b'], ['a', 'b'], ['a']), { push: [], drop: [], take: [], lose: ['b'] }); // quitado en el otro
  const k = ['saga|10', 'saga|404609', 'off|anime', 'off|terror', 'orden|movie-saga-series-person', 'movie|tmdb:1']; assert.deepEqual(parseNote(writeNote(k)).sort(), ['off|anime', 'off|terror', 'orden|movie-saga-series-person', 'saga|10', 'saga|404609']); assert.deepEqual(parseNote(''), []);
});

const { filesOf, isTitle, episode } = await import('../web/lib/mine.js');
test('archivos propios de un título', () => {
  const g = (name, ...files) => ({ name, files: files.map((n, i) => ({ name: n, link: name + n, size: i + 1 })) });
  const movie = (titles, year, ...l) => filesOf([g('Enlaces guardados', ...l)], { titles, year }).map(f => f.name);
  assert.deepEqual(movie(['John Wick'], 2014, 'John.Wick.2014.1080p.mkv', 'John.Wick.Chapter.2.2017.mkv', 'John Wick 2.mkv', 'John.Wick.mkv', '[Grupo] John Wick (2014) [Castellano].mkv', 'John.Wick.S01E01.mkv').sort(), ['John.Wick.2014.1080p.mkv', 'John.Wick.mkv', '[Grupo] John Wick (2014) [Castellano].mkv'].sort());
  assert.deepEqual(movie(['El caballero oscuro', 'The Dark Knight'], 2008, 'The.Dark.Knight.Rises.2012.mkv', 'The.Dark.Knight.2008.UHD.mkv', 'El caballero oscuro 1080p.mkv', 'The Dark Knight Rises.mkv').length, 2);
  assert.ok(isTitle('Amélie (2001).mkv', ['Amelie'], 2001)); assert.ok(!isTitle('Dark Matter S01E01.mkv', ['Dark'])); assert.ok(!isTitle('', ['Dark']));
  assert.deepEqual([episode('Dark.S02E07.mkv'), episode('Dark 1x03.mkv'), episode('Dark 1920x1080.mkv'), episode('Dark T1 E12')], [{ s: 2, e: 7 }, { s: 1, e: 3 }, null, { s: 1, e: 12 }]);
  const lib = [g('Dark.S01.1080p', '01 - S01E01.mkv', '02 - S01E02.mkv'), g('Dark Matter S01', 'Dark.Matter.S01E01.mkv'), g('Enlaces guardados', 'Dark.S02E01.mkv', 'Dark.mkv')];
  assert.deepEqual(filesOf(lib, { titles: ['Dark'], series: true }).map(f => [f.ep.s, f.ep.e]), [[1, 1], [1, 2], [2, 1]]);
  assert.equal(filesOf(lib, { titles: ['Dark'], series: true, s: 1, e: 2 }).length, 1);
  assert.equal(filesOf([g('El faro (2024) 1080p', 'vídeo.mkv')], { titles: ['El faro'], year: 2024 }).length, 1);
});
