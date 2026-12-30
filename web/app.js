import { h, toast, webUrl, size, qr } from './lib/dom.js';
import { native } from './lib/http.js';
import * as store from './lib/store.js';
import * as tmdb from './lib/tmdb.js';
import * as ad from './lib/alldebrid.js';
import * as ext from './lib/addons.js';
import { play, closePlayer } from './lib/player.js';
import * as nav from './lib/nav.js';

const view = document.getElementById('view'), enc = encodeURIComponent, tv = !!native?.play;
const go = hash => { location.hash = hash; };
const titleHash = (t, vid) => `#/t/${enc(t.type)}/${enc(t.id)}${vid ? '/' + enc(vid) : ''}`;
const plain = ({ type, id, title, year, poster, background }) => ({ type, id, title, year, poster, background });
const tabs = [['#/', 'Inicio'], ['#/buscar', 'Buscar'], ['#/lista', 'Mi lista'], ['#/alldebrid', 'AllDebrid'], ['#/ajustes', 'Ajustes']];
let turn = 0; // descarta respuestas de una pantalla que ya se ha cerrado

const image = (src, cls) => webUrl(src) ? h('img', { src, alt: '', loading: 'lazy', class: cls, onerror: e => e.target.remove() }) : null;
const note = (title, text, ...actions) => h('div', { class: 'note' }, h('h2', {}, title), h('p', {}, text), actions.length ? h('div', { class: 'actions' }, actions) : null);
const busy = text => h('p', { class: 'busy' }, text);
const link = (href, text, cls) => h('a', { href, class: 'btn ' + (cls || '') }, text);
const bar = p => p?.dur ? h('span', { class: 'prog' }, h('i', { style: `width:${Math.min(100, p.pos / p.dur * 100)}%` })) : null;

const card = t => h('a', { class: 'card', href: titleHash(t) }, h('span', { class: 'art' }, h('b', {}, t.title), image(t.poster)), h('span', { class: 'cap' }, t.title), h('small', {}, t.year));
const shelf = (name, kids) => h('section', { class: 'shelf' }, h('h2', {}, name), h('div', { class: 'row' }, kids));

function lazyShelf(name, load, mine) {
  const s = shelf(name, busy('Cargando…'));
  load().then(items => { if (mine !== turn) return; items.length ? s.lastChild.replaceChildren(...items.slice(0, 30).map(card)) : s.remove(); })
    .catch(e => { if (mine === turn) s.lastChild.replaceChildren(busy(e.message)); });
  return s;
}
function resumeCard(x) {
  const s = h('div', { class: 'resume' }, h('button', { class: 'card wide', onclick: () => x.adLink ? playFile({ name: x.title, link: x.adLink }) : go(x.hash) },
    h('span', { class: 'art' }, h('b', {}, x.title), image(x.background || x.poster), bar(x)), h('span', { class: 'cap' }, x.title), h('small', {}, x.sub || 'AllDebrid')),
    h('button', { class: 'drop', 'aria-label': 'Quitar ' + x.title + ' de Seguir viendo', onclick: () => { store.dropProgress(x.key); s.remove(); } }, 'Quitar'));
  return s;
}

// ---------- pantallas ----------
function home(mine) {
  const watching = store.watching(), rows = [...(store.secret('tmdb') ? tmdb.rows() : []), ...ext.rows()];
  view.replaceChildren(...[
    watching.length && shelf('Seguir viendo', watching.map(resumeCard)),
    !rows.length && note('Todo listo para zarpar', 'Conecta TMDB para ver el catálogo, tu cuenta de AllDebrid para ver tus archivos, o añade los addons que quieras.', link(native?.setupStart ? '#/movil' : '#/ajustes', native?.setupStart ? 'Configurar con el móvil' : 'Abrir Ajustes', 'main')),
    ...rows.map(([n, f]) => lazyShelf(n, f, mine)),
  ].filter(Boolean));
}

function search(mine, q = '') {
  const input = h('input', { type: 'search', value: q, placeholder: 'Película o serie', 'aria-label': 'Buscar', enterkeyhint: 'search' });
  const out = h('div', { class: 'stack' });
  view.replaceChildren(h('form', { class: 'line', onsubmit: e => { e.preventDefault(); const v = input.value.trim(); if (v) go('#/buscar/' + enc(v)); } }, input, h('button', { class: 'main' }, 'Buscar')), out);
  if (!q) { if (!tv) input.focus(); return; }
  const rows = [...(store.secret('tmdb') ? [['TMDB', () => tmdb.search(q)]] : []), ...ext.searchRows(q)];
  if (!rows.length) return out.append(note('Aún no hay dónde buscar', 'Conecta TMDB o añade un addon con buscador.', link('#/ajustes', 'Abrir Ajustes', 'main')));
  let left = rows.length, found = 0;
  const state = busy('Buscando…'); out.append(state);
  rows.forEach(([n, f]) => f().then(items => { if (items.length) { found++; state.before(shelf(n, items.slice(0, 40).map(card))); } })
    .catch(e => state.before(busy(`${n}: ${e.message}`)))
    .finally(() => { if (!--left) found ? state.remove() : state.textContent = `Sin resultados para «${q}».`; }));
}

function list() {
  const l = store.myList();
  view.replaceChildren(h('h1', {}, 'Mi lista'), l.length ? h('div', { class: 'grid' }, l.map(card)) : note('Tu lista está vacía', 'Abre una película o serie y pulsa «Añadir a mi lista».'));
}

async function detail(mine, type, id, vid) {
  view.replaceChildren(busy('Cargando…'));
  let m = null;
  if (store.secret('tmdb') && (/^tt\d/.test(id) || id.startsWith('tmdb:'))) m = await tmdb.meta(type, id).catch(e => { if (!ext.addons().length) throw e; return null; });
  if (!m) m = await ext.meta(type, id);
  if (mine !== turn) return;
  if (!m) return view.replaceChildren(note('No hay ficha de este título', 'Ni TMDB ni tus addons tienen sus datos.', link('#/', 'Volver al inicio')));
  const saved = plain({ ...m, type, id });
  const star = h('button', { onclick: () => { star.textContent = store.toggleList(saved) ? 'Quitar de mi lista' : 'Añadir a mi lista'; } }, store.inList(id) ? 'Quitar de mi lista' : 'Añadir a mi lista');
  const body = h('div', { class: 'stack' });
  view.replaceChildren(h('article', { class: 'detail' }, image(m.background, 'back'),
    h('div', { class: 'head' }, h('h1', {}, m.title),
      h('p', { class: 'facts' }, [m.year, m.runtime, m.rating && '★ ' + m.rating, ...(m.genres || [])].filter(Boolean).join('  ·  ')),
      h('p', {}, m.overview), h('div', { class: 'actions' }, star)), body));
  if (!m.seasons) return sources(mine, body, saved, m.streamId, '');

  if (vid) {
    // La temporada suele ir en el id (tt123:1:2); si no, se recorren todas.
    let ep = null; const parts = vid.split(':'), guess = Number(parts[parts.length - 2]);
    for (const s of [...m.seasons].sort((a, b) => (b.n === guess) - (a.n === guess))) { ep = (await m.loadSeason(s.n)).find(v => v.id === vid); if (ep) break; }
    if (mine !== turn) return;
    const label = ep ? `T${ep.season} E${ep.episode} · ${ep.title || ''}` : 'Episodio';
    body.append(h('div', { class: 'eptop' }, h('h2', {}, label), link(titleHash(saved), 'Todos los episodios')), ep?.overview ? h('p', {}, ep.overview) : '');
    return sources(mine, body, saved, vid, label);
  }
  const eps = h('div', { class: 'eps' }), chips = m.seasons.map(s => h('button', { onclick: () => season(s.n) }, s.name));
  let pick = 0;
  async function season(n) {
    const me = ++pick;
    chips.forEach((c, i) => c.setAttribute('aria-pressed', m.seasons[i].n === n));
    eps.replaceChildren(busy('Cargando episodios…'));
    try {
      const vs = await m.loadSeason(n); if (me !== pick) return;
      eps.replaceChildren(...vs.map(v => { const p = store.progress(v.id);
        return h('a', { class: 'ep', href: titleHash(saved, v.id) }, h('span', { class: 'still' }, h('b', {}, v.episode), image(v.thumbnail), bar(p)),
          h('span', {}, h('strong', {}, `${v.episode}. ${v.title || 'Episodio'}`), h('small', {}, [v.released, p?.done && 'Visto'].filter(Boolean).join(' · ')), h('span', { class: 'plot' }, v.overview))); }));
    } catch (e) { if (me === pick) eps.replaceChildren(busy(e.message)); }
  }
  body.append(h('div', { class: 'chips' }, chips), eps);
  season(m.seasons[0].n);
}

function sources(mine, body, t, vid, sub) {
  const from = ext.streamAddons(t.type, vid), box = h('div', { class: 'stack' });
  body.append(h('h2', {}, 'Dónde verlo'), box);
  if (!from.length) return box.append(note('Ningún addon cubre este título', 'Añade en Ajustes un addon que ofrezca vídeo, o abre tus archivos de AllDebrid.', link('#/ajustes', 'Añadir addon', 'main'), link('#/alldebrid', 'Mis archivos')));
  const subs = ext.subtitles(t.type, vid).catch(() => []);
  for (const a of from) {
    const out = h('div', { class: 'opts' }, busy('Buscando…'));
    box.append(h('section', {}, h('h3', {}, a.manifest.name), out));
    ext.streams(a, t.type, vid).then(ss => { if (mine === turn) out.replaceChildren(...(ss.length ? ss.map(s => option(s, t, vid, sub, subs)) : [busy('Sin resultados.')])); })
      .catch(e => { if (mine === turn) out.replaceChildren(busy(e.message)); });
  }
}
function option(s, t, vid, sub, subs) {
  const page = webUrl(s.externalUrl) || (s.ytId && 'https://www.youtube.com/watch?v=' + enc(s.ytId));
  const text = [h('strong', {}, s.name || 'Ver'), h('span', {}, s.description || s.title)];
  if (!webUrl(s.url) && !page) return h('div', { class: 'opt off' }, text, h('small', {}, 'No compatible: no es un enlace de vídeo directo'));
  if (!webUrl(s.url)) return h('a', { class: 'opt', href: page, target: '_blank', rel: 'noopener noreferrer' }, text, h('small', {}, 'Se abre fuera de Nemo'));
  return h('button', { class: 'opt', onclick: async () => {
    const mine = turn, more = await Promise.race([subs, new Promise(r => setTimeout(r, 2500, []))]);
    if (mine !== turn || document.querySelector('.player')) return;
    play({ url: s.url, title: sub ? `${t.title} · ${sub}` : t.title, key: vid, info: { ...t, sub: sub || t.year || 'Película', hash: titleHash(t, sub && vid) },
      headers: s.behaviorHints?.proxyHeaders?.request, subtitles: [...(s.subtitles || []), ...more] });
  } }, text, !tv && s.behaviorHints?.notWebReady ? h('small', {}, 'Puede que necesite VLC en este dispositivo') : null);
}

let opening = false;
async function playFile(f) {
  if (opening) return; opening = true; toast('Preparando el vídeo…');
  try {
    const u = await ad.unlock(f.link);
    play({ url: u.url, title: f.name, key: 'ad:' + f.link, info: { title: f.name, adLink: f.link }, streams: u.streams, convert: s => ad.converted(u.id, s) });
  } catch (e) { toast(e.message); } finally { opening = false; }
}
async function debrid(mine) {
  if (!store.secret('alldebrid')) return view.replaceChildren(h('h1', {}, 'AllDebrid'), note('Conecta tu cuenta', 'Verás aquí los enlaces guardados y los archivos que ya tienes listos.', link('#/ajustes', 'Conectar', 'main')));
  view.replaceChildren(h('h1', {}, 'AllDebrid'), busy('Leyendo tu cuenta…'));
  const groups = await ad.library(); if (mine !== turn) return;
  if (!groups.length) return view.replaceChildren(h('h1', {}, 'AllDebrid'), note('No hay vídeos en tu cuenta', 'Aquí aparecen los enlaces que guardas y los archivos ya listos.'));
  const out = h('div', { class: 'stack' });
  const draw = q => out.replaceChildren(...groups.map(g => {
    const fs = g.files.filter(f => (g.name + ' ' + f.name).toLowerCase().includes(q.toLowerCase()));
    return fs.length ? h('section', { class: 'opts' }, h('h2', {}, g.name), fs.map(f => h('button', { class: 'opt', onclick: () => playFile(f) }, h('strong', {}, f.name), h('small', {}, size(f.size)), bar(store.progress('ad:' + f.link))))) : null;
  }).filter(Boolean));
  view.replaceChildren(h('h1', {}, 'AllDebrid'), h('div', { class: 'line' }, h('input', { type: 'search', placeholder: 'Filtrar mis archivos', 'aria-label': 'Filtrar mis archivos', oninput: e => draw(e.target.value) })), out);
  draw('');
}

async function waitPin(p, mine) {
  const end = Date.now() + p.expires_in * 1000;
  while (mine === turn && Date.now() < end) {
    await new Promise(r => setTimeout(r, 5000)); if (mine !== turn) return false;
    const c = await ad.pinCheck(p);
    if (c.activated && c.apikey) { await store.setSecret('alldebrid', c.apikey); return true; }
  }
  return false;
}

// Solo en la tele: sirve una página en la red de casa para configurar todo desde el móvil.
function phone(mine) {
  const url = native?.setupStart?.();
  if (!url) return view.replaceChildren(note('No hay red local', 'Conecta la tele a la misma wifi que el móvil y vuelve a intentarlo.', h('button', { class: 'main', onclick: route }, 'Reintentar'), link('#/ajustes', 'Ajustes')));
  const state = h('ul', { class: 'state' });
  const now = () => ({ tmdb: !!store.secret('tmdb'), alldebrid: !!store.secret('alldebrid'), addons: ext.addons().map(a => a.manifest.name) });
  const draw = () => { const s = now(); state.replaceChildren(h('li', {}, 'AllDebrid: ' + (s.alldebrid ? 'conectado' : 'sin conectar')), h('li', {}, 'TMDB: ' + (s.tmdb ? 'conectado' : 'sin conectar')), h('li', {}, 'Addons: ' + (s.addons.join(', ') || 'ninguno'))); return s; };
  let pin = null;
  const act = {
    state: draw,
    tmdb: async v => { await tmdb.api('/configuration', {}, v); await store.setSecret('tmdb', v); toast('TMDB conectado.'); return draw(); },
    addon: async v => { const { name } = await ext.install(v); toast(name + ' añadido.'); return { ...draw(), added: name }; },
    alldebrid: async () => {
      if (!pin) {
        pin = await ad.pinStart();
        waitPin(pin, mine).then(ok => { if (ok) { toast('AllDebrid conectado.'); draw(); } }, e => toast(e.message)).finally(() => { pin = null; });
      }
      return { pin: pin.pin, url: webUrl(pin.user_url) || 'https://alldebrid.com/pin/' };
    },
  };
  globalThis.__remote = async (id, text) => {
    let out;
    try { const q = JSON.parse(text); if (mine !== turn || !act.hasOwnProperty(q.action)) throw new Error('Vuelve a escanear el código.'); out = await act[q.action](String(q.value || '').trim()); }
    catch (e) { out = { error: e.message }; }
    native.setupReply(id, JSON.stringify(out));
  };
  view.replaceChildren(h('h1', {}, 'Configura con el móvil'), h('div', { class: 'pair' }, qr(url), h('div', { class: 'stack' },
    h('p', {}, 'Con el móvil en la misma wifi que la tele, abre la cámara y apunta al código. Podrás pegar tus addons y tu clave de TMDB, y conectar AllDebrid.'),
    h('p', { class: 'facts' }, url), state, h('div', { class: 'actions' }, link('#/', 'Listo', 'main'), link('#/ajustes', 'Ajustes')))));
  draw();
}

function settings(mine) {
  const again = () => mine === turn && settings(mine);
  const adBox = h('div', { class: 'box' });
  const adForm = () => {
    if (store.secret('alldebrid')) {
      const who = h('p', {}, 'Comprobando la cuenta…');
      adBox.replaceChildren(who, h('button', { onclick: async () => { await store.setSecret('alldebrid', ''); again(); } }, 'Desconectar'));
      ad.user().then(u => { who.textContent = `Conectado como ${u.username}. ${u.isPremium ? 'Premium hasta el ' + new Date(u.premiumUntil * 1000).toLocaleDateString('es-ES') + '.' : 'La cuenta no es premium.'}`; }, e => { who.textContent = e.message; });
    } else adBox.replaceChildren(h('p', {}, 'Recibirás un código para confirmar en la web de AllDebrid. Aquí no se escribe ninguna contraseña.'), h('button', { class: 'main', onclick: pin }, 'Conectar AllDebrid'));
  };
  async function pin() {
    adBox.replaceChildren(busy('Pidiendo un código…'));
    try {
      const p = await ad.pinStart(), site = webUrl(p.base_url) || 'https://alldebrid.com/pin/', full = webUrl(p.user_url) || site;
      adBox.replaceChildren(tv ? h('p', {}, 'Escanea el código con el móvil, o entra en ' + site.replace(/^https?:\/\//, '') + ' y escribe:') : h('p', {}, 'Entra en ', h('a', { href: full, target: '_blank', rel: 'noopener noreferrer' }, site.replace(/^https?:\/\//, '')), ' con el móvil o el PC y escribe:'),
        h('div', { class: 'pair' }, tv ? qr(full) : null, h('p', { class: 'pin' }, p.pin)), busy('Esperando tu confirmación…'));
      if (await waitPin(p, mine)) { toast('AllDebrid conectado.'); return again(); }
      if (mine === turn) { toast('El código ha caducado. Pide otro.'); adForm(); }
    } catch (e) { if (mine === turn) { toast(e.message); adForm(); } }
  }
  adForm();
  const form = (label, hint, attrs, text, save) => {
    const input = h('input', { 'aria-label': label, placeholder: hint, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...attrs });
    return h('form', { class: 'line', onsubmit: async e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; try { toast(await save(v)); again(); } catch (x) { toast(x.message); } } }, input, h('button', { class: 'main' }, text));
  };
  const tm = store.secret('tmdb')
    ? [h('p', {}, 'Conectado.'), h('button', { onclick: async () => { await store.setSecret('tmdb', ''); again(); } }, 'Quitar clave')]
    : [h('p', {}, 'Carátulas, sinopsis y temporadas. La clave es gratuita: se pide en themoviedb.org, en Ajustes, API.'),
      form('Clave de TMDB', 'Clave de TMDB', { type: 'password' }, 'Guardar', async v => { await tmdb.api('/configuration', {}, v); await store.setSecret('tmdb', v); return 'TMDB conectado.'; })];
  view.replaceChildren(h('h1', {}, 'Ajustes'), h('div', { class: 'settings' },
    native?.setupStart ? h('section', {}, h('h2', {}, 'Desde el móvil'), h('p', {}, 'Escanea un código QR y pega ahí tus addons y claves, sin escribir con el mando.'), link('#/movil', 'Mostrar código QR', 'main')) : null,
    h('section', {}, h('h2', {}, 'Addons'), h('p', {}, 'Compatible con addons de Stremio que den enlaces de vídeo directos. Tú eliges cuáles, y respondes de tener derecho a ver lo que ofrecen.'),
      form('Dirección del addon', 'https://…/manifest.json', { type: 'text', inputmode: 'url' }, 'Añadir', async v => (await ext.install(v)).name + ' añadido.'),
      ext.addons().map(a => h('div', { class: 'addon' }, h('div', {}, h('strong', {}, a.manifest.name), h('small', {}, [new URL(a.url).host, a.manifest.version].filter(Boolean).join(' · '))),
        h('button', { 'aria-label': 'Quitar ' + a.manifest.name, onclick: async () => { await ext.remove(a.url); again(); } }, 'Quitar')))),
    h('section', {}, h('h2', {}, 'AllDebrid'), adBox),
    h('section', {}, h('h2', {}, 'TMDB'), tm),
    h('p', { class: 'fine' }, store.encrypted() ? 'Tus claves y addons se guardan cifrados en este dispositivo.' : 'Aviso: aquí no se puede cifrar. Tus claves se guardan sin cifrar en este dispositivo.'),
    h('p', { class: 'fine' }, 'Nemo usa la API de TMDB, pero no está avalada ni certificada por TMDB.')));
}

// ---------- navegación ----------
function route() {
  closePlayer(); native?.setupStop?.();
  const mine = ++turn, [p = '', ...r] = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  document.getElementById('nav').replaceChildren(...tabs.map(([href, t]) => h('a', { href, 'aria-current': href === '#/' + p ? 'page' : null }, t)));
  scrollTo(0, 0);
  const run = { '': home, buscar: search, lista: list, t: detail, alldebrid: debrid, ajustes: settings, movil: phone }[p] || home;
  Promise.resolve().then(() => run(mine, ...r)).catch(e => { if (mine === turn) view.replaceChildren(note('No se ha podido cargar', e.message, h('button', { class: 'main', onclick: route }, 'Reintentar'), link('#/', 'Inicio'))); });
}
globalThis.__back = () => { if (closePlayer()) return true; if (location.hash.replace(/^#\/?/, '')) { history.length > 1 ? history.back() : go('#/'); return true; } return false; };
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.fullscreenElement) closePlayer(); });

if (tv) document.documentElement.classList.add('tv');
store.openVault().then(() => {
  nav.start();
  addEventListener('hashchange', route);
  route();
  window.__nemoReady = true;
});
if (!native && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
