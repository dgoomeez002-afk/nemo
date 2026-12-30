import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document = {}; globalThis.location = { href: 'https://x.test/' };
const { cleanUrl, base, path, supports } = await import('../web/lib/addons.js');
const { toVtt, pick } = await import('../web/lib/subs.js');
const { flatten } = await import('../web/lib/alldebrid.js');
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
const { newer } = await import('../web/lib/update.js');
test('versiones', () => { assert.ok(newer('v1.0.10', '1.0.9')); assert.ok(!newer('v1.0.9', '1.0.9')); assert.ok(!newer('v1.0.9', '1.0.10')); assert.ok(newer('v1.1.0', '1.0.99')); assert.ok(!newer('beta', '1.0.1')); });
const { quality } = await import('../web/lib/quality.js');
test('calidad', () => {
  const q = quality({ name: 'X 2160p', description: 'HDR10 Dolby Vision\n🇪🇸 Castellano 5.1 12,5 GB' });
  assert.equal(q.res, '4K'); assert.deepEqual(q.tags, ['Dolby Vision', 'HDR', '5.1', 'Castellano']); assert.equal(q.bytes, 12.5e9);
  assert.equal(quality({ name: 'algo' }).res, ''); assert.equal(quality({ behaviorHints: { filename: 'a.1080p.mkv' } }).res, '1080p');
});
const { parse } = await import('../web/lib/skip.js');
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
