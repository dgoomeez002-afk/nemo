import { h, toast, webUrl, size, qr, icon } from './lib/dom.js';
import { native, onTv, NetError, http } from './lib/http.js';
import { encode, decode, tele } from './lib/backup.js';
import * as store from './lib/store.js';
import * as tmdb from './lib/tmdb.js';
import * as ad from './lib/alldebrid.js';
import { fileUrl, torrentUrl, releaseTorrentUrl } from './lib/web-media.js';
import * as torrent from './lib/torrent.js';
import * as ext from './lib/addons.js';
import { play, closePlayer, backPlayer } from './lib/player.js';
import * as nav from './lib/nav.js';
import { quality } from './lib/quality.js';
import { visible, remember, opens } from './lib/available.js';
import { palette, hsl, hex } from './lib/color.js';
import * as update from './lib/update.js';
import { fit } from './lib/probe.js';
import { FACES, face, photo, shrink, lock, opens as pinOpens } from './lib/profiles.js';

const view = document.getElementById('view'), enc = encodeURIComponent, tv = onTv, hand = !!native?.load && !onTv; // hand: la app en un móvil Android
const go = hash => { location.hash = hash; };
const titleHash = (t, vid) => `#/t/${enc(t.type)}/${enc(t.id)}${vid ? '/' + enc(vid) : ''}`;
const plain = ({ type, id, title, year, poster, background, thumb }) => ({ type, id, title, year, poster, background, thumb });
const tabs = [['#/buscar', 'Buscar', 'narrow', 'search'], ['#/torrent', 'Torrents', 'narrow', 'download'], ['#/', 'Inicio'], ['#/series', 'Series', 'wide'], ['#/peliculas', 'Películas', 'wide'], ['#/lista', 'Favoritos'], ['#/alldebrid', 'AllDebrid'], ['#/ajustes', 'Ajustes', 'narrow', 'gear']];
let turn = 0, unique = 0; // descarta respuestas de una pantalla que ya se ha cerrado

const image = (src, cls) => webUrl(src) ? h('img', { src, alt: '', loading: 'lazy', decoding: 'async', class: cls, onerror: e => e.target.remove() }) : null;
const note = (title, text, ...actions) => h('div', { class: 'note' }, h('h2', {}, title), h('p', {}, text), actions.length ? h('div', { class: 'actions' }, actions) : null);
const busy = text => h('p', { class: 'busy' }, text);
const link = (href, text, cls) => h('a', { href, class: 'btn ' + (cls || '') }, text);
const bar = p => p?.dur ? h('span', { class: 'prog' }, h('i', { style: `width:${Math.min(100, p.pos / p.dur * 100)}%` })) : null;

const facts = m => h('p', { class: 'facts' }, [m.type === 'series' ? 'Serie' : m.type === 'movie' ? 'Película' : null, ...(m.genres || []), m.year, m.runtime].filter(Boolean).join('  ·  '), m.age ? h('span', { class: 'age' }, m.age) : null, m.rating ? h('span', { class: 'star' }, '★ ' + m.rating) : null);
const logo = m => webUrl(m.logo) ? h('img', { class: 'logo', src: m.logo, alt: m.title, onerror: e => e.target.replaceWith(m.title) }) : m.title;

function card(t, tall) {
  tall = tall === true && t.poster;
  const a = h('a', { class: tall ? 'card tall' : 'card', 'aria-label': t.title, href: titleHash(t), 'data-spot': true }, h('span', { class: 'art' }, image(tall ? t.poster : t.thumb || t.background || t.poster), tall ? null : h('b', {}, t.title)));
  a.item = t; return withMenu(a);
}
// ---------- menú de una carátula: mantener OK o el dedo, clic derecho o el botón ⋯ ----------
function marks(el) { // corazón si es favorita, ✓ si la película ya se ha visto
  const { fav, seen } = store.flags(), id = el.item.id, on = [fav.has(id) && 'hearted', el.item.type === 'movie' && seen.has(id) && 'check'].filter(Boolean), k = on.join(), old = el.querySelector('.flags');
  if ((old?.dataset.k || '') === k) return; old?.remove(); if (k) el.querySelector('.art')?.append(h('span', { class: 'flags', 'data-k': k }, on.map(icon)));
}
const remark = () => { for (const c of view.querySelectorAll('.card')) if (c.menu) marks(c); };
function withMenu(el, drop) {
  el.menu = true; marks(el); el.setAttribute('aria-description', 'Mantén pulsado para ver más opciones');
  onHold(el, at => titleMenu(el, at, drop), true);
  if (!tv) el.append(h('span', { class: 'more', title: 'Más opciones', onclick: e => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); titleMenu(el, { x: r.left, y: r.bottom + 4 }, drop); } }, icon('more')));
  return el;
}
function setFav(t) { const on = store.toggleList(plain(t)); for (const [k, v] of kept) if (v.page === 'lista') kept.delete(k); toast(on ? 'Añadida a favoritos.' : 'Quitada de favoritos.'); return on; }
function titleMenu(el, at, drop) {
  const t = el.item, born = Date.now(), half = t.key ? t : store.resumeOf(t.id), ep = /^T\d+ E\d+/.exec(half?.sub || '')?.[0], fav = store.inList(t.id), movie = t.type === 'movie' && !t.adLink, seen = movie && store.flags().seen.has(t.id), page = titleHash(t);
  const act = (face, name, fn, back) => h('button', { onclick: () => { if (Date.now() - born < 250) return; closeMenu(back); fn(); } }, icon(face), name);
  const last = act('close', 'Cancelar', () => {}, true), rows = [
    half ? act('play', ep ? 'Seguir con ' + ep : 'Seguir viendo', () => t.adLink || t.key ? el.click() : go(half.hash)) : null,
    t.adLink ? null : act('info', 'Ver ficha', () => go(page)),
    t.adLink ? null : act(fav ? 'hearted' : 'heart', fav ? 'Quitar de favoritos' : 'Añadir a favoritos', () => {
      setFav(t); remark(); if (!fav || here.page !== 'lista') return;
      const next = el.nextElementSibling || el.previousElementSibling; el.remove(); next ? next.focus() : route(); // en Favoritos, desaparece de la lista
    }, true),
    movie ? act(seen ? 'restart' : 'check', seen ? 'Marcar como no vista' : 'Marcar como vista', () => { store.setSeen(t.id, [t.id], !seen, false); if (!seen && half) { store.dropProgress(half.key); if (drop) return drop('Marcada como vista.'); } remark(); toast(seen ? 'Marcada como no vista.' : 'Marcada como vista.'); }, true) : null,
    half && movie ? act('restart', 'Ver desde el principio', () => { store.dropProgress(half.key); go(half.hash); }) : null,
    drop ? act('close', 'Quitar de Inicio', () => drop()) : null].filter(Boolean);
  openMenu(el, t.title, '', []);
  const box = popup.box, acts = h('div', { class: 'acts' }, rows, last), poster = image(t.poster || t.thumb || t.background, 'mini-poster'); box.classList.add('tmenu');
  box.firstChild.replaceChildren(h('div', { class: 'thead' }, poster || '', h('div', {}, h('h2', {}, t.title), h('p', {}, [t.type === 'series' ? 'Serie' : movie ? 'Película' : '', t.year || half?.year].filter(Boolean).join(' · ')))), acts);
  // Con ratón se abre donde está el puntero, sin salirse de la pantalla aunque luego crezca.
  const place = () => { const p = box.firstChild, z = p.getBoundingClientRect(), k = z.width / p.offsetWidth || 1; p.style.left = Math.max(12, Math.min(at.x, innerWidth - z.width - 12)) / k + 'px'; p.style.top = Math.max(12, Math.min(at.y, innerHeight - z.height - 12)) / k + 'px'; };
  const free = at && !tv && innerWidth > 900; if (free) { box.classList.add('at'); place(); }
  rows[0].focus({ preventScroll: true });
  if (!store.kid() && store.secret('tmdb') && String(t.id).startsWith('tmdb:')) tmdb.meta(t.type, t.id).then(m => { if (!m?.trailer || popup?.box !== box) return; last.before(h('a', { class: 'btn', href: 'https://www.youtube.com/watch?v=' + enc(m.trailer), target: '_blank', rel: 'noopener noreferrer', onclick: () => closeMenu() }, icon('film'), 'Ver tráiler')); if (free) place(); }, () => {});
}
// Con ratón, cada fila lleva una flecha a cada lado; también se puede arrastrar. Las teclas no pasan por ellas.
function arrows(row) {
  if (tv) return [];
  const go = d => e => { e.stopPropagation(); row().scrollBy({ left: d * row().clientWidth * .85, behavior: 'smooth' }); };
  return [h('button', { class: 'slide prev', tabindex: '-1', 'aria-hidden': 'true', onclick: go(-1) }, icon('prev')), h('button', { class: 'slide next', tabindex: '-1', 'aria-hidden': 'true', onclick: go(1) }, icon('next'))];
}
function ends(row) { const box = row.parentElement; if (!box) return; box.classList.toggle('more-prev', row.scrollLeft > 4); box.classList.toggle('more-next', row.scrollLeft < row.scrollWidth - row.clientWidth - 4); }
if (!tv) {
  const rowOf = e => e.target.closest?.('.shelf:not(.found),.slider')?.querySelector('.row,.cats');
  document.addEventListener('pointerover', e => { const r = e.pointerType === 'mouse' && rowOf(e); if (r) ends(r); });
  document.addEventListener('scroll', e => { if (e.target.matches?.('.row,.cats')) ends(e.target); }, true);
  let drag = null, moved = false;
  document.addEventListener('pointerdown', e => { moved = false; if (e.pointerType !== 'mouse' || e.button || e.target.closest('.slide,.drop')) return; const r = e.target.closest('.row,.cats'); if (r && !r.closest('.found') && r.scrollWidth > r.clientWidth) drag = { r, x: e.clientX, left: r.scrollLeft }; });
  document.addEventListener('pointermove', e => { if (!drag) return; const d = e.clientX - drag.x; if (!moved && Math.abs(d) < 7) return; moved = true; drag.r.classList.add('dragging'); drag.r.scrollLeft = drag.left - d; });
  const drop = () => { drag?.r.classList.remove('dragging'); drag = null; };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop); addEventListener('blur', drop);
  document.addEventListener('click', e => { if (moved) { moved = false; e.preventDefault(); e.stopPropagation(); } }, true); // soltar tras arrastrar no abre el título
  document.addEventListener('dragstart', e => { if (e.target.closest?.('.row,.cats')) e.preventDefault(); });
}
const shelf = (name, kids) => { const row = h('div', { class: 'row' }, kids); return h('section', { class: 'shelf' }, h('h2', {}, name), arrows(() => row), row); };

// Cada fila pide sus datos cuando está cerca de verse.
const near = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { near.unobserve(e.target); e.target.load(); } }), { rootMargin: '1200px' });
function lazyShelf(name, load, mine, tall) {
  const s = shelf(name, busy('Cargando…'));
  s.load = async () => {
    try {
      const items = visible(await load()); if (mine !== turn) return;
      items.length ? s.lastChild.replaceChildren(...items.slice(0, 30).map(t => card(t, tall))) : s.remove();
    } catch (e) { if (mine === turn) s.lastChild.replaceChildren(busy(e.message)); }
  };
  near.observe(s);
  return s;
}
// Qué se ve en Inicio: se elige en Ajustes › Personalización.
const HOME = [['hero', 'Destacados', 'La portada grande de arriba'], ['watching', 'Seguir viendo', 'Lo que has dejado a medias'], ['fresh', 'Episodios nuevos', 'De las series que sigues, en el último mes'], ['worlds', 'Universos', 'Marvel, Star Wars, Pixar, Harry Potter…'], ['similar', 'Recomendaciones', 'Títulos parecidos a lo que has visto'],
  ['popular', 'Tendencias y populares', 'Lo más visto y lo mejor valorado'], ['addons', 'Filas de tus addons', 'Los catálogos que añaden tus addons'], ['cats', 'Categorías', 'Acción, comedia, terror…']];
const shows = id => store.pref('home.' + id, true), unfinished = () => shows('watching') ? store.watching() : [];

// Aparece solo si hay algo: así Inicio no da saltos con una fila vacía.
function freshShelf(mine) {
  const s = shelf('Episodios nuevos', []); s.hidden = true;
  tmdb.fresh(store.following(), store.opened).then(l => {
    if (mine !== turn || !l.length) return;
    s.lastChild.replaceChildren(...l.map(t => { const c = card(t); c.href = titleHash(t, t.vid); c.setAttribute('aria-label', `${t.title}, ${t.label}, nuevo`); c.querySelector('b').append(h('small', { class: 'fresh' }, t.label + ' · Nuevo')); return c; }));
    s.hidden = false; if (spotFor && document.activeElement?.closest('.shelf')) nav.on.focus(document.activeElement);
  }, () => {});
  return s;
}

// Una tarjeta por saga o estudio; dentro está todo lo suyo.
function worldShelf(mine) {
  const s = shelf('Universos', tmdb.worlds().map(w => {
    const art = h('span', { class: 'art' }, h('b', {}, w.name)), a = h('a', { class: 'card world', 'data-spot': true, href: '#/universo/' + w.id }, art);
    a.item = { title: w.name, overview: 'Películas y series de ' + w.name + '.', adLink: true };
    a.load = () => tmdb.worldArt(w.id).then(v => { if (!v || mine !== turn) return; const pic = image(v.thumb || v.background); if (pic) art.prepend(pic); a.item.background = v.background; if (spotFor === a.item) backdrop(v.background); }, () => {});
    near.observe(a); return a;
  }));
  return s;
}
async function worldPage(mine, id) {
  view.replaceChildren(busy('Cargando…'));
  const w = await tmdb.world(id); if (mine !== turn) return;
  if (!w || !(w.movies.length + w.series.length)) return view.replaceChildren(note('No hay nada que mostrar', store.kid() ? 'No hay títulos de este universo para la edad del perfil.' : 'TMDB no ha devuelto títulos de este universo.', link('#/', 'Volver al inicio', 'main')));
  view.replaceChildren(h('h1', {}, w.name), ...[['Películas', w.movies], ['Series', w.series]].filter(([, l]) => l.length).map(([n, l]) => found(n, visible(l))));
  if (tv) view.querySelector('.card')?.focus({ preventScroll: true });
}

// Menú de un título: se abre manteniendo OK o el dedo encima, o con el botón derecho.
let popup = null, enter = false;
addEventListener('keydown', e => { if (e.key === 'Enter') enter = true; }, true); addEventListener('keyup', e => { if (e.key === 'Enter') enter = false; }, true);
let pressing = false; addEventListener('pointerdown', () => { pressing = true; }, true); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { pressing = false; }, true);
function closeMenu(refocus = true) { if (!popup) return false; const { box, from, done } = popup; popup = null; box.remove(); done?.(); if (refocus && from.isConnected) from.focus({ preventScroll: true }); return true; }
function openMenu(from, title, text, actions) {
  closeMenu(false);
  let held = enter; const born = Date.now(); // OK sigue pulsado al abrirse: no debe elegir nada hasta soltarlo
  const box = h('div', { class: 'overlay sheet pop', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onclick: e => { if (e.target === box && Date.now() - born > 700) closeMenu(); } },
    h('div', {}, h('h2', {}, title), text ? h('p', {}, text) : null, actions.map(([name, fn], i) => h('button', { class: i ? null : 'main', onclick: () => { if (Date.now() - born < 250) return; closeMenu(!fn); fn?.(); } }, name))));
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.repeat || held)) e.preventDefault(); }, true);
  box.addEventListener('keyup', () => { held = false; }, true);
  // Abierto con el dedo o el ratón aún apretados: al soltar no debe elegir lo que haya debajo; hace falta otro toque.
  let armed = !pressing; box.addEventListener('pointerdown', () => { armed = true; }, true);
  box.addEventListener('click', e => { if (!armed && e.detail) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  popup = { box, from }; document.body.append(box); box.querySelector('button')?.focus();
}
// Teclado de 4 cifras. ask(pin) devuelve el texto del error, o nada si vale. Resuelve con el PIN, o null si se cancela.
function pinPad(title, ask) {
  closeMenu(false);
  return new Promise(resolve => {
    const from = document.activeElement; let pin = '', busy = false, result = null;
    const dots = h('div', { class: 'dots4', role: 'status' }), note = h('p', { role: 'alert' }), draw = () => { dots.replaceChildren(...[0, 1, 2, 3].map(i => h('i', { class: i < pin.length ? 'on' : null }))); dots.setAttribute('aria-label', pin.length + ' de 4 cifras'); };
    async function add(n) {
      if (busy || pin.length > 3) return; pin += n; note.textContent = ''; draw(); if (pin.length < 4) return;
      busy = true; const wrong = await ask(pin); busy = false;
      if (popup?.box !== box) return;
      if (wrong) { note.textContent = wrong; pin = ''; draw(); } else { result = pin; closeMenu(); }
    }
    const back = () => { pin = pin.slice(0, -1); draw(); };
    const box = h('div', { class: 'overlay sheet pop pad', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div', {}, h('h2', {}, title), dots, note,
      h('div', { class: 'keys' }, [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => h('button', { onclick: () => add(n) }, String(n))), h('button', { onclick: () => closeMenu() }, 'Cancelar'), h('button', { onclick: () => add(0) }, '0'), h('button', { onclick: back }, 'Borrar'))));
    box.addEventListener('keydown', e => { if (/^\d$/.test(e.key)) add(e.key); else if (e.key === 'Backspace') { e.preventDefault(); back(); } else if (e.key === 'Enter' && e.repeat) e.preventDefault(); });
    popup = { box, from, done: () => resolve(result) }; document.body.append(box); draw(); box.querySelector('.keys button').focus();
  });
}
let misses = 0, until = 0;
const unlock = p => !p.pin ? Promise.resolve('') : pinPad('PIN de ' + p.name, async pin => {
  if (Date.now() < until) return `Espera ${Math.ceil((until - Date.now()) / 1000)} segundos.`;
  if ((await Promise.all([p.pin].flat().map(x => pinOpens(x.pin || x, pin)))).some(Boolean)) { misses = 0; return ''; }
  if (++misses >= 5) { misses = 0; until = Date.now() + 30000; return 'Demasiados intentos. Espera 30 segundos.'; }
  return 'Ese no es el PIN.';
});

// ---------- reproducir, con el límite de tiempo del perfil infantil ----------
function start(media) { store.timeLeft() <= 0 ? timeUp(() => start(media)) : play({ ...media, onnext: start, timeup: timeUp }); }
function timeUp(more) {
  const me = store.profile(), admin = store.adminOf(me), locks = admin?.pin ? [admin] : store.profiles().filter(p => !p.kid && p.pin), boss = admin?.pin ? admin.name : 'una persona mayor', none = store.limitToday(me) === 0 && store.usedToday() <= 0;
  openMenu(document.activeElement || document.body, none ? 'Hoy no toca ver vídeos' : 'Se acabó el tiempo de hoy', locks.length ? (admin?.pin ? admin.name : 'Una persona mayor') + ' puede dar más tiempo con su PIN.' : 'Podrás ver más otro día.', [
    ['Cerrar', () => { closePlayer(); }],
    ...(locks.length ? [['Dar 30 minutos más', async () => { if (await unlock({ name: boss, pin: locks }) !== null) { store.addUse(Math.min(0, store.timeLeft()) - 1800); more(); } else if (document.querySelector('.player')) timeUp(more); }]] : [])]);
}
const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'], LIMITS = [null, 30, 60, 90, 120, 180, 0];
const span = m => m == null ? 'Sin límite' : m === 0 ? 'Nada' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 : '');
const long = m => m == null ? 'sin límite' : m === 0 ? 'nada' : [m >= 60 && Math.floor(m / 60) + ' h', m % 60 && m % 60 + ' min'].filter(Boolean).join(' '), STEPS = [0, 15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 240, 300, null];
// Tiempo de vídeo: el mismo entre semana y otro el fin de semana, o uno para cada día.
function dayPicker(p, changed) {
  const box = h('div', { class: 'days' }), all = (from, to) => { const d = store.daysOf(p).slice(from, to); return d.every(x => x === d[0]) ? d[0] : undefined; };
  let each = all(0, 5) === undefined || all(5, 7) === undefined;
  const set = (from, to, m) => { p.days = store.daysOf(p).map((x, i) => i >= from && i < to ? m : x); delete p.limit; draw(); changed?.(); };
  const mode = v => { if (v === each) return; each = v; if (!v) { const d = store.daysOf(p); p.days = d.map((x, i) => i < 5 ? d[0] : d[5]); delete p.limit; } draw(); changed?.(); };
  const line = (name, from, to) => { const now = all(from, to); return h('div', { class: 'dayline' }, h('strong', {}, name), h('div', { class: 'swatches' }, LIMITS.map(m => h('button', { type: 'button', 'data-k': from + '-' + m, 'aria-pressed': String(now === m), onclick: () => set(from, to, m) }, span(m))))); };
  const step = (i, m, by) => { const at = m == null ? STEPS.length - 1 : STEPS.filter(x => x != null && x <= m).length - 1, to = STEPS[at + by]; return h('button', { type: 'button', 'data-k': i + (by > 0 ? 'mas' : 'menos'), 'aria-label': (by > 0 ? 'Más tiempo el ' : 'Menos tiempo el ') + DAYS[i].toLowerCase(), 'aria-disabled': to === undefined ? 'true' : null, onclick: () => to !== undefined && set(i, i + 1, to) }, by > 0 ? '+' : '−'); };
  function draw() {
    const held = box.contains(document.activeElement) ? document.activeElement.dataset.k : null, d = store.daysOf(p), a = all(0, 5), b = all(5, 7), today = (new Date().getDay() + 6) % 7;
    box.replaceChildren(h('div', { class: 'modes' }, [[false, 'Por semana'], [true, 'Día a día']].map(([v, t]) => h('button', { type: 'button', 'data-k': 'modo' + v, 'aria-pressed': String(each === v), onclick: () => mode(v) }, t))),
      ...(each ? [h('div', { class: 'daygrid' }, DAYS.map((n, i) => h('div', { class: 'day' }, h('strong', {}, n, i === today ? h('small', {}, 'hoy') : null), step(i, d[i], -1), h('output', {}, d[i] === 0 ? 'Nada' : d[i] == null ? 'Sin límite' : long(d[i])), step(i, d[i], 1))))]
        : [line('De lunes a viernes', 0, 5), line('Sábado y domingo', 5, 7), h('p', { class: 'sum' }, a === b ? (a == null ? 'Puede ver vídeos sin límite todos los días.' : a ? `Puede ver ${long(a)} cada día.` : 'No puede ver vídeos ningún día.') : `De lunes a viernes, ${a ? long(a) + ' al día' : long(a)}. El fin de semana, ${b ? long(b) + ' al día' : long(b)}.`)]));
    if (held) [...box.querySelectorAll('button')].find(b => b.dataset.k === held)?.focus({ preventScroll: true });
  }
  draw(); return box;
}

// ---------- ¿quién está viendo? ----------
let choosing = null;
function closeWho() { if (!choosing?.free) return false; const { box, from } = choosing; choosing = null; box.remove(); if (from?.isConnected) from.focus({ preventScroll: true }); return true; }
function who(free) {
  if (choosing) return;
  const all = store.profiles(), at = free ? store.profile().id : store.lastProfile();
  const box = h('div', { class: 'overlay who', role: 'dialog', 'aria-modal': 'true', 'aria-label': '¿Quién está viendo?' }, h('h1', {}, '¿Quién está viendo?'),
    h('div', { class: 'people' }, all.map(p => h('button', { 'data-id': p.id, onclick: async () => { if (await unlock(p) !== null) enterAs(p.id); } }, face(p.face), h('strong', {}, p.name), h('small', {}, p.kid ? 'Infantil' : p.pin ? 'Con PIN' : '')))),
    free ? h('div', { class: 'actions' }, store.kid() ? null : h('button', { onclick: () => { closeWho(); go('#/ajustes/perfiles'); } }, 'Editar perfiles'), h('button', { onclick: closeWho }, 'Cancelar')) : null);
  choosing = { box, free, from: document.activeElement }; document.body.append(box);
  ([...box.querySelectorAll('.people button')].find(b => b.dataset.id === at) || box.querySelector('button')).focus();
}
function enterAs(id) {
  const started = !!here;
  store.useProfile(id); try { sessionStorage.setItem('nemo.now', JSON.stringify(id)); } catch { /* da igual */ }
  if (choosing) { choosing.box.remove(); choosing = null; }
  tmdb.forget(); kept.clear(); here = null; theme(); if (sizable) scale();
  if (started && location.hash.replace(/^#\/?/, '')) go('#/'); else route();
}

function onHold(el, fn, mouse) { // mouse: también vale mantener el botón del ratón
  let timer, since = 0, done = false, x = 0, y = 0;
  const stop = () => { clearTimeout(timer); timer = 0; }, fire = at => { stop(); if (done) return; done = true; fn(at); };
  el.addEventListener('keydown', e => { if (e.key !== 'Enter') return stop(); e.preventDefault(); // Algunas teles repiten la tecla sin marcarla como repetida.
    if (e.repeat || (timer && Date.now() - since > 250)) { if (timer) fire(); return; } done = false; stop(); since = Date.now(); timer = setTimeout(() => fire(), 550); });
  el.addEventListener('keyup', e => { if (e.key === 'Enter' && timer) { stop(); el.click(); } });
  el.addEventListener('blur', stop);
  el.addEventListener('pointerdown', e => { done = false; if (e.pointerType === 'mouse' && (!mouse || e.button) || e.target.closest('.more')) return; x = e.clientX; y = e.clientY; stop(); timer = setTimeout(() => fire(e.pointerType === 'mouse' ? { x, y } : null), 550); });
  el.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - x, e.clientY - y) > 6) stop(); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, stop);
  el.addEventListener('contextmenu', e => { e.preventDefault(); const mouse = e.button === 2 && e.pointerType !== 'touch'; fire(mouse ? { x: e.clientX, y: e.clientY } : null); if (mouse) done = false; });
  el.addEventListener('click', e => { if (done) { done = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
}

function resumeCard(x) {
  const left = Math.max(1, Math.round((x.dur - x.pos) / 60)), ep = /^T\d+ E\d+/.exec(x.sub || '')?.[0];
  const b = h('button', { class: 'card', 'data-spot': true }, h('span', { class: 'art' }, image(x.thumb || x.background || x.poster), h('b', {}, x.title), bar(x)));
  b.item = x;
  const s = h('div', { class: 'resume' }, b, h('small', { class: 'under' }, [ep, `Quedan ${left} min`].filter(Boolean).join(' · ')));
  function drop(said) {
    const row = s.closest('.shelf'), near = (s.nextElementSibling || s.previousElementSibling)?.querySelector('.card'), other = near || row?.nextElementSibling?.querySelector('.card') || view.querySelector('.hero a') || document.querySelector('#nav [aria-current]');
    store.hideProgress(x.key); s.remove(); if (!near) row?.remove(); else if (row.last === b) row.last = near;
    other?.focus({ preventScroll: true }); if (tv && other) nav.on.focus(other); toast(typeof said === 'string' ? said : 'Quitado de Inicio.');
  }
  // tabindex -1: las flechas nunca pasan por esta equis, solo se usa con el ratón o el dedo.
  if (!tv) s.append(h('button', { class: 'drop', tabindex: '-1', 'aria-label': 'Quitar ' + x.title + ' de Inicio', title: 'Quitar de Inicio', onclick: drop }, '✕'));
  withMenu(b, drop);
  b.addEventListener('click', () => x.adLink ? playFile({ name: x.title, link: x.adLink }) : go(x.hash));
  return s;
}

const resumeShelf = l => { const s = shelf('Seguir viendo', l.map(resumeCard)); s.classList.add('watching'); return s; };

// ---------- fondo a pantalla completa del título enfocado con el mando ----------
const stage = document.getElementById('stage'), spot = document.getElementById('spot');
let spotFor = null, spotTimer;
function backdrop(src) {
  const old = [...stage.children];
  document.body.classList.toggle('staged', !!webUrl(src));
  if (!webUrl(src)) return stage.replaceChildren();
  if (old.length && old[old.length - 1].src === src) return;
  const i = h('img', { src, alt: '', onload: () => { i.classList.add('on'); setTimeout(() => old.forEach(o => o.remove()), 400); }, onerror: () => i.remove() });
  stage.append(i);
}
function clearSpot() { spotFor = null; clearTimeout(spotTimer); document.body.classList.remove('spotting', 'staged'); stage.replaceChildren(); spot.replaceChildren(); view.style.paddingTop = ''; document.querySelectorAll('.past').forEach(e => e.classList.remove('past')); }
nav.on.focus = el => {
  if (el.closest('.overlay')) return false; // en una ventana encima se desplaza su propia lista
  if (document.documentElement.classList.contains('ficha')) { // solo se desplaza la lista, nunca la ficha
    const list = el.closest('.opts,.eps'), row = el.closest('.row,.chips');
    if (list) { const a = el.getBoundingClientRect(), b = list.getBoundingClientRect(); list.scrollTo({ top: list.scrollTop + a.top - b.top - (b.height - a.height) / 2, behavior: nav.glide() }); }
    else row?.scrollTo({ left: el.offsetLeft - 100, behavior: nav.glide() });
    return true;
  }
  const s = el.closest('.shelf'), t = el.item;
  if (!s || !s.parentElement.matches('#view.rows') || innerWidth < 900) {
    if (spotFor) clearSpot();
    const top = tv && view.matches('.rows') && el.closest('.hero,#bar');
    if (!top) return false;
    view.querySelector('.hero')?.paint?.(); scrollTo({ top: 0, behavior: nav.glide() });
    return true;
  }
  s.last = el;
  const row = s.querySelector('.row'), pad = parseFloat(getComputedStyle(row).paddingLeft), box = el.closest('.resume') || el;
  row.scrollTo({ left: row.scrollLeft + box.getBoundingClientRect().left - pad, behavior: nav.glide() });
  // Sin portada encima, la primera fila no puede bajar sola: se le hace sitio al texto del título.
  let to = scrollY + s.getBoundingClientRect().top - innerHeight * .58;
  if (to < 0) { view.style.paddingTop = parseFloat(getComputedStyle(view).paddingTop) - to + 'px'; to = 0; }
  scrollTo({ top: to, behavior: nav.glide() });
  for (const e of view.children) e.classList.toggle('past', !!(e.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING));
  document.body.classList.add('spotting');
  if (!t || t === spotFor) return true;
  spotFor = t; clearTimeout(spotTimer);
  const draw = m => spot.replaceChildren(h('h2', {}, logo(m)), t.adLink ? '' : facts(m), h('p', { class: 'plot' }, m.overview), el.menu ? h('p', { class: 'fine' }, `Mantén pulsado ${tv ? 'OK' : 'Intro'} para más opciones`) : '');
  // Pasando deprisa solo cambia el nombre; el logotipo, el texto y el fondo se cargan al parar.
  if (nav.rapid()) spot.replaceChildren(h('h2', {}, t.title)); else draw(t);
  spotTimer = setTimeout(async () => {
    draw(t);
    backdrop(t.background || t.poster);
    if (!store.secret('tmdb') || !String(t.id).startsWith('tmdb:')) return;
    const m = await tmdb.meta(t.type, t.id).catch(() => null);
    if (m && spotFor === t) draw(m);
  }, 240);
  return true;
};
// Con 'click' y no con 'pointerdown': quitar el texto mueve las filas, y el clic caería en otro sitio.
addEventListener('click', e => { if (spotFor && e.detail) clearSpot(); });
addEventListener('wheel', e => {
  if (spotFor) clearSpot();
  // En la ficha, la rueda mueve la lista esté donde esté el ratón.
  if (!tv && document.documentElement.classList.contains('ficha') && !e.ctrlKey && !e.target.closest?.('.opts,.eps,.overlay')) { const l = [...view.querySelectorAll('.duo>.stack:not([hidden])>.opts,.duo>.stack:not([hidden])>.eps')].pop(), s = e.target.closest('.side'); if (l && !(s && s.scrollHeight > s.clientHeight + 2)) l.scrollTop += e.deltaMode ? e.deltaY * 40 : e.deltaY; }
}, { passive: true });

// Tele: arriba y abajo pasan siempre de una fila a la siguiente, y cada fila recuerda dónde estabas.
nav.on.step = (key, el) => {
  const panel = key === 'ArrowLeft' && el.closest?.('.panel');
  if (panel && !el.matches('input:not([readonly])')) { // desde un apartado de Ajustes se vuelve a su nombre, no al que quede más cerca
    const a = el.getBoundingClientRect(), side = [...panel.querySelectorAll('a[href],button,input')].some(x => { const b = x.getBoundingClientRect(); return b.width && b.right <= a.left + 4 && b.top < a.bottom && b.bottom > a.top; });
    if (!side) { document.querySelector('.parts [aria-pressed=true]').focus(); return true; }
  }
  if (!tv || !['ArrowUp', 'ArrowDown'].includes(key) || !view.matches('.rows') || document.querySelector('.overlay')) return false;
  const can = e => [...e.querySelectorAll('a[href]:not([tabindex="-1"]),button:not([tabindex="-1"])')].find(x => x.getClientRects().length);
  const all = [document.getElementById('bar'), ...view.children].filter(can), at = all.findIndex(e => e.contains(el));
  if (at < 0) return false;
  const next = all[at + (key === 'ArrowDown' ? 1 : -1)]; if (!next) return true;
  const to = next.id === 'bar' ? next.querySelector('[aria-current]') || can(next) : next.last?.isConnected ? next.last : can(next);
  to.focus({ preventScroll: true });
  if (!nav.on.focus(to)) to.scrollIntoView({ block: 'center', behavior: nav.glide() });
  return true;
};
function toTop() {
  clearSpot(); scrollTo({ top: 0, behavior: 'smooth' });
  (view.querySelector('.hero a') || document.querySelector('#nav [aria-current]'))?.focus({ preventScroll: true }); view.querySelector('.hero')?.paint?.();
}

// ---------- portada ----------
let heroTimer;
function hero(load, mine, type) {
  const box = h('section', { class: 'hero', 'aria-label': 'Destacados' }), still = matchMedia('(prefers-reduced-motion:reduce)').matches || tv;
  let items = [], at = 0, dots = null, moving = [], drag = null, moved = false; const slides = [];
  // Pasa sola cada 5 segundos, salvo con algo abierto encima, con el dedo puesto o cuando no se ve.
  const again = () => { clearTimeout(heroTimer); if (items.length > 1) heroTimer = setTimeout(() => { if (mine !== turn) return; if (!spotFor && !document.hidden && !drag && box.isConnected && box.getBoundingClientRect().bottom > 60 && !document.querySelector('.overlay')) step(1); else again(); }, 5000); };
  const near = d => (at + d + items.length) % items.length, step = d => show(near(d), d);
  box.step = step; box.wake = () => { if (!items.length) return; slides[at].sync(); box.paint(); again(); }; box.paint = () => { if (tv && items[at] && !spotFor) backdrop(items[at].background); };
  // Cada destacado se dibuja una vez y se reutiliza.
  function slide(i) {
    if (slides[i]) { slides[i].sync(); return slides[i]; }
    const t = items[i], save = h('button', { class: 'pill', onclick: () => { setFav(t); el.sync(); remark(); } }), name = h('h1', {}, t.title), line = h('div', {}, facts(t)), pic = tv ? null : image(t.background, 'pic');
    if (pic) { pic.loading = 'eager'; pic.draggable = false; }
    const el = slides[i] = h('div', { class: 'lead' }, pic, h('div', { class: 'copy' }, name, line, h('p', { class: 'plot' }, t.overview), h('div', { class: 'actions' }, h('a', { class: 'btn pill solid', href: titleHash(t), draggable: 'false' }, icon('play'), 'Ver'), save)));
    el.sync = () => { const on = store.inList(t.id); if (el.on !== on) { el.on = on; save.replaceChildren(icon(on ? 'hearted' : 'heart'), 'Favorita'); } }; el.sync();
    tmdb.meta(t.type, t.id).then(m => { if (m) { name.replaceChildren(logo(m)); line.replaceChildren(facts(m)); } }, () => {});
    return el;
  }
  const place = (el, x) => { el.style.transform = x ? `translate3d(${x}px,0,0)` : ''; };
  function settle() { moving.splice(0).forEach(a => a.cancel()); slides.forEach((s, i) => { if (s) { place(s, 0); if (i !== at) s.remove(); } }); }
  function glide(list) { moving = list.map(([el, from, to]) => { place(el, to); return el.animate([{ transform: `translate3d(${from}px,0,0)` }, { transform: `translate3d(${to}px,0,0)` }], { duration: 340, easing: 'cubic-bezier(.22,.8,.3,1)' }); }); const mark = moving; mark[0].onfinish = () => { if (moving === mark) settle(); }; }
  // dir: hacia dónde pasa; x: lo que ya se había arrastrado con el dedo.
  function show(i, dir, x = 0) {
    settle(); const old = slides[at], held = old?.contains(document.activeElement) ? [...old.querySelectorAll('.actions>*')].indexOf(document.activeElement) : -1, next = slide(i), w = box.clientWidth;
    at = i; if (next !== old) box.insertBefore(next, dots); [...dots.children].forEach((d, n) => n === i ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current'));
    box.paint();
    if (tv && !type && (document.activeElement === document.body || !document.activeElement)) next.querySelector('.actions>*').focus({ preventScroll: true });
    if (held >= 0) next.querySelectorAll('.actions>*')[held]?.focus({ preventScroll: true });
    if (old && old !== next && dir && !still) glide([[old, x, -dir * w], [next, dir * w + x, 0]]); else settle();
    if (!tv && items.length > 1) slide(near(1)); // la siguiente se va cargando
    again();
  }
  // Deslizar con el dedo o arrastrar con el ratón. Si el gesto es vertical, la página se desplaza como siempre.
  function release(e) {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; if (!d.on) return;
    const w = box.clientWidth, dir = d.x < 0 ? 1 : -1, fast = Math.abs(d.x) / Math.max(1, e.timeStamp - d.t) > .35 && Math.abs(d.x) > 24;
    if (e.type === 'pointerup' && (fast || Math.abs(d.x) > w * .22)) return show(near(dir), dir, d.x);
    if (still) settle(); else glide([[slides[at], d.x, 0], ...(d.other && d.other !== slides[at] ? [[d.other, dir * w + d.x, dir * w]] : [])]); again();
  }
  if (!tv) {
    box.addEventListener('pointerdown', e => { moved = false; if (items.length < 2 || !e.isPrimary || e.button) return; drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t: e.timeStamp, x: 0 }; });
    box.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return; const x = e.clientX - drag.x0, y = e.clientY - drag.y0;
      if (!drag.on) { if (Math.max(Math.abs(x), Math.abs(y)) < 8) return; if (Math.abs(y) > Math.abs(x)) { drag = null; return; } settle(); clearTimeout(heroTimer); drag.on = moved = true; try { box.setPointerCapture(e.pointerId); } catch { /* ya soltado */ } }
      const dir = x < 0 ? 1 : -1, other = slide(near(dir)); drag.x = x;
      if (drag.other !== other || drag.dir !== dir) { if (drag.other && drag.other !== other) { drag.other.remove(); place(drag.other, 0); } drag.other = other; drag.dir = dir; box.insertBefore(other, dots); }
      place(slides[at], x); place(other, dir * box.clientWidth + x);
    });
    box.addEventListener('pointerup', release); box.addEventListener('pointercancel', release);
    box.addEventListener('dragstart', e => e.preventDefault());
    box.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true); // arrastrar sobre «Ver» no lo abre
    let wheel = 0; box.addEventListener('wheel', e => { if (Math.abs(e.deltaX) < 12 || Math.abs(e.deltaX) < Math.abs(e.deltaY) || items.length < 2) return; e.preventDefault(); if (e.timeStamp - wheel > 700) { wheel = e.timeStamp; step(e.deltaX > 0 ? 1 : -1); } }, { passive: false }); // panel táctil del portátil
  }
  load().then(l => { if (mine !== turn) return; l = l.filter(x => x.background && x.overview);
    items = visible(l).slice(0, 5);
    if (!items.length) return box.remove(); dots = h('div', { class: 'dots' }, items.map((x, i) => h('button', { tabindex: '-1', 'aria-label': 'Destacado ' + (i + 1), onclick: () => i !== at && show(i, i > at ? 1 : -1) }))); box.replaceChildren(dots); show(0, 0); }, () => box.remove());
  return box;
}
nav.on.edge = (key, el) => { const b = el.closest?.('.hero'); if (!b || !['ArrowLeft', 'ArrowRight'].includes(key)) return false; b.step(key === 'ArrowRight' ? 1 : -1); return true; };

// ---------- pantallas ----------
const cats = (type, list, extra = []) => { const row = catList(type, list, extra); return tv ? row : h('div', { class: 'slider' }, arrows(() => row), row); };
const catList = (type, list, extra) => h('nav', { class: 'cats', 'aria-label': 'Categorías' }, extra, list.map(([id, name]) => h('a', { href: `#/genero/${type}/${id}/${enc(name)}` }, name)));
function browse(mine, type) {
  const on = !!store.secret('tmdb'), want = id => type || shows(id), watching = type ? [] : unfinished(), kid = store.kid(), all = [...(on ? tmdb.rows(type, store.lastSeen()) : []), ...(kid ? [] : ext.rows(type))];
  const rows = [...(on ? tmdb.rows(type, want('similar') ? store.lastSeen() : null).filter(([n]) => want('popular') || n.startsWith('Porque viste')) : []), ...(want('addons') && !kid ? ext.rows(type) : [])];
  view.classList.add('rows');
  view.replaceChildren(...[
    on && want('hero') && hero(() => tmdb.trending(type), mine, type),
    on && !tv && want('cats') && cats(type || 'movie', tmdb.genres(type || 'movie'), type ? [] : [h('a', { class: 'narrow', href: '#/series' }, 'Series'), h('a', { class: 'narrow', href: '#/peliculas' }, 'Películas')]),
    watching.length && resumeShelf(watching),
    on && !type && shows('fresh') && freshShelf(mine),
    on && !type && shows('worlds') && worldShelf(mine),
    all.length && !rows.length && !watching.length && !(on && (want('hero') || want('cats'))) && note('Inicio está vacío', 'Has ocultado todas sus filas. Puedes volver a mostrarlas en Ajustes.', link('#/ajustes/personalizacion', 'Elegir qué se ve', 'main')),
    !all.length && kid && note('Falta conectar TMDB', 'El perfil infantil lo necesita para saber la edad de cada título. Conéctalo desde un perfil normal, en Ajustes.', h('button', { class: 'main', onclick: () => who(true) }, 'Cambiar de perfil')),
    !all.length && !kid && note('Todo listo para zarpar', 'Conecta TMDB para ver el catálogo, tu cuenta de AllDebrid para ver tus archivos, o añade los addons que quieras.', link(tv ? '#/movil' : hand ? '#/ajustes/conectores' : '#/ajustes', tv ? 'Configurar con el móvil' : hand ? 'Conectar mis cuentas' : 'Abrir Ajustes', 'main')),
    ...rows.map(([n, f]) => lazyShelf(n, f, mine)),
    on && tv && want('cats') && cats(type || 'movie', tmdb.genres(type || 'movie')),
  ].filter(Boolean));
  if (tv && !type && !view.querySelector('.hero') && !document.querySelector('#bar').contains(document.activeElement)) document.querySelector('#bar [aria-current]')?.focus({ preventScroll: true });
}
const home = mine => browse(mine);
async function genrePage(mine, type, id, name) {
  const grid = h('div', { class: 'grid' }), more = h('button', { onclick: () => load() }, 'Cargar más');
  let page = 0;
  async function load() {
    more.disabled = true;
    try { const l = await tmdb.genre(type, id, ++page); if (mine !== turn) return; grid.append(...l.map(card)); if (l.last) more.remove(); else if (!l.length && page < 6) return load(); }
    catch (e) { page--; toast(e.message); }
    more.disabled = false;
  }
  view.replaceChildren(h('h1', {}, name || 'Categoría'), cats(type, tmdb.genres(type)), grid, h('div', {}, more));
  await load();
}

// Buscar sin escribir nada: recomendaciones según lo visto y tus favoritos, y tendencias.
function ideas(mine, out) {
  if (!store.secret('tmdb')) return store.kid() || out.append(...ext.rows().slice(0, 4).map(([n, f]) => lazyShelf(n, f, mine, true)));
  const seen = store.lastSeen(), fav = store.myList().find(x => String(x.id).startsWith('tmdb:') && x.id !== seen?.id);
  out.append(...[seen && shows('similar') && lazyShelf('Porque viste ' + seen.title, () => tmdb.similar(seen), mine, true), fav && shows('similar') && lazyShelf('Porque te gusta ' + fav.title, () => tmdb.similar(fav), mine, true),
    lazyShelf('Películas del momento', () => tmdb.trending('movie'), mine, true), lazyShelf('Series del momento', () => tmdb.trending('series'), mine, true)].filter(Boolean));
}

// Resultados: carátulas hacia abajo que ocupan todo el ancho; en el móvil, dos por fila.
function found(name, items) {
  const s = shelf(name, items.map(t => { const c = card(t, true); c.append(h('span', { class: 'name' }, t.title, t.year ? h('small', {}, t.year) : null)); return c; }));
  s.classList.add('found'); return s;
}
function search(mine, q = '') {
  const out = h('div', { class: 'stack' }); let timer, ask = 0, shown = null, whole = false;
  // Mientras se escribe solo se pregunta a TMDB. A los addons, al pulsar Buscar: así no se les satura.
  async function run(text, all) {
    const me = ++ask, live = () => me === ask && mine === turn; clearTimeout(timer); top.classList.toggle('asked', !!text);
    const hash = '#/buscar' + (text ? '/' + enc(text) : ''); if (mine === turn && location.hash !== hash) { history.replaceState(history.state, '', hash); if (here) here.hash = hash; }
    if (!text) { shown = ''; out.replaceChildren(); return ideas(mine, out); }
    if (text === shown && (whole || !all)) return;
    const on = store.secret('tmdb'), addons = store.kid() ? [] : ext.searchRows(text), rows = [...(on ? [['Resultados', () => tmdb.search(text, all)]] : []), ...(all || !on ? addons : [])];
    if (!rows.length) return out.replaceChildren(note('Aún no hay dónde buscar', 'Conecta TMDB o añade un addon con buscador.', link('#/ajustes', 'Abrir Ajustes', 'main')));
    const got = rows.map(() => null), errors = []; let left = rows.length;
    const draw = () => {
      if (!live()) return; const any = got.some(l => l?.length); if (left && !any) { if (!out.querySelector('.found')) out.replaceChildren(busy('Buscando…')); return; } // lo anterior se queda hasta tener algo nuevo
      const held = out.contains(document.activeElement);
      out.replaceChildren(...got.map((l, i) => l?.length ? found(rows[i][0], l) : null).filter(Boolean), ...errors.map(e => busy(e)), ...(left ? [busy('Buscando en tus addons…')] : any ? [] : [busy(`Sin resultados para «${text}».`)]), ...(!left && !all && on && addons.length ? [busy('Pulsa Buscar para mirar también en tus addons.')] : []));
      if (held) out.querySelector('.card')?.focus({ preventScroll: true });
    };
    shown = text; whole = !!all; draw();
    await Promise.all(rows.map(([n, f], i) => f().then(l => { got[i] = l.slice(0, 60); }, e => { if (live()) { errors.push(`${n}: ${e.message}`); shown = null; } }).finally(() => { left--; draw(); })));
  }
  const input = h('input', { type: 'search', value: q, placeholder: 'Película o serie', 'aria-label': 'Buscar', enterkeyhint: 'search', autocomplete: 'off', oninput: () => { clearTimeout(timer); const v = input.value.trim(); timer = setTimeout(() => run(v.length > 1 ? v : '', false), 350); } });
  const top = h('div', { class: 'seek' }, h('form', { class: 'line', onsubmit: e => { e.preventDefault(); const v = input.value.trim(); if (v) { run(v, true); if (!tv && matchMedia('(pointer:coarse)').matches) input.blur(); } } }, input, h('button', { class: 'main' }, 'Buscar')), store.secret('tmdb') ? cats('movie', tmdb.genres('movie')) : null);
  view.replaceChildren(top, out);
  if (!q && !tv && innerWidth > 900) input.focus({ preventScroll: true });
  return run(q, true);
}

function list() {
  const l = store.myList();
  view.replaceChildren(h('h1', {}, 'Favoritos'), l.length ? h('div', { class: 'grid' }, l.map(card)) : note('Aún no tienes favoritos', 'Mantén pulsada una carátula, o ábrela, y elige «Añadir a favoritos».'));
}

async function detail(mine, type, id, vid) {
  view.replaceChildren(busy('Cargando…'));
  let m = null;
  if (store.secret('tmdb') && (/^tt\d/.test(id) || id.startsWith('tmdb:'))) m = await tmdb.meta(type, id).catch(e => { if (!ext.addons().length) throw e; return null; });
  if (!m && !store.kid()) m = await ext.meta(type, id);
  if (mine !== turn) return;
  if (store.kid() && !(m && await tmdb.allowed({ type, id: m.id }))) { if (mine === turn) view.replaceChildren(note('No disponible en este perfil', 'Este título no es para la edad del perfil, o no se sabe para qué edad es.', link('#/', 'Volver al inicio', 'main'))); return; }
  if (mine !== turn) return;
  if (!m) return view.replaceChildren(note('No hay ficha de este título', 'Ni TMDB ni tus addons tienen sus datos.', link('#/', 'Volver al inicio')));
  const saved = plain({ ...m, type, id });
  const body = h('div', { class: 'stack' }), last = m.seasons ? store.lastEpisode(id) : null, p = m.seasons ? last : store.progress(m.streamId), half = p && !p.done && !vid ? p : null;
  const fav = h('button', { onclick: () => mark(setFav(saved)) }), mark = on => fav.replaceChildren(icon(on ? 'hearted' : 'heart'), on ? 'Quitar de favoritos' : 'Añadir a favoritos'); mark(store.inList(id));
  const ep1 = m.seasons && half && /^T\d+ E\d+/.exec(half.sub || '')?.[0];
  const similar = m.similar?.length && !vid ? shelf('Más como esto', m.similar.slice(0, 20).map(card)) : null;
  const resume = half ? h('div', { class: 'left' }, h('span', { class: 'track' }, h('i', { style: `width:${half.pos / half.dur * 100}%` })), `Quedan ${Math.max(1, Math.round((half.dur - half.pos) / 60))} min`) : null;
  const about = h('div', { class: 'about' }, h('p', { class: 'plot' }, m.overview), m.cast?.length ? h('p', { class: 'fine' }, 'Reparto: ' + m.cast.join(', ')) : null, m.by?.length ? h('p', { class: 'fine' }, (m.seasons ? 'Creada por ' : 'Dirigida por ') + m.by.join(' y ')) : null);
  // En pantallas anchas la ficha está siempre a la vista y solo se mueve la lista de la derecha. Los títulos similares se abren ahí.
  const wide = tv || matchMedia('(min-width:901px)').matches, more = wide && m.similar?.length && !vid ? h('div', { class: 'stack', hidden: true }, h('h2', {}, 'Más como esto'), h('div', { class: 'opts' }, h('div', { class: 'grid' }, m.similar.slice(0, 18).map(card)))) : null;
  const swap = more ? h('button', { onclick: () => { const on = more.hidden; more.hidden = !on; body.hidden = on; swap.replaceChildren(icon(on ? 'list' : 'grid'), on ? (m.seasons ? 'Ver episodios' : 'Ver fuentes') : 'Ver similares'); if (on) more.querySelector('.card').focus({ preventScroll: true }); } }, icon('grid'), 'Ver similares') : null;
  if (wide) document.documentElement.classList.add('ficha');
  const menu = h('div', { class: 'menu' },
    vid ? h('a', { class: 'btn', href: titleHash(saved) }, icon('list'), 'Todos los episodios') : null,
    ep1 ? h('a', { class: 'btn', href: half.hash }, icon('play'), 'Seguir con ' + ep1) : null,
    m.trailer && !store.kid() ? h('a', { class: 'btn', href: 'https://www.youtube.com/watch?v=' + enc(m.trailer), target: '_blank', rel: 'noopener noreferrer' }, icon('film'), 'Ver tráiler') : null,
    fav, swap,
    half && !m.seasons ? h('button', { onclick: e => { store.dropProgress(m.streamId); e.currentTarget.remove(); resume.remove(); toast('Empezará desde el inicio.'); menu.firstChild.focus(); } }, icon('restart'), 'Empezar desde el inicio') : null);
  view.replaceChildren(h('article', { class: 'detail' }, image(m.background, 'back'), h('div', { class: 'duo' },
    h('div', { class: 'side' }, h('div', { class: 'cover' }, image(m.poster)), h('div', { class: 'title' }, h('h1', {}, logo(m)), facts(m)), about, resume, menu), body, more), wide ? null : similar));
  if (tv) menu.firstChild.focus({ preventScroll: true });
  if (!m.seasons) return sources(mine, body, saved, m.streamId, '', { logo: m.logo, overview: m.overview });

  if (vid) {
    // La temporada suele ir en el id (tt123:1:2); si no, se recorren todas.
    let ep = null; const parts = vid.split(':'), guess = Number(parts[parts.length - 2]);
    for (const s of [...m.seasons].sort((a, b) => (b.n === guess) - (a.n === guess))) { ep = (await m.loadSeason(s.n)).find(v => v.id === vid); if (ep) break; }
    if (mine !== turn) return;
    const label = ep ? `T${ep.season} E${ep.episode} · ${ep.title || ''}` : 'Episodio';
    body.append(h('h2', {}, label), ep?.overview ? h('p', {}, ep.overview) : '');
    return sources(mine, body, saved, vid, label, { logo: m.logo, overview: ep?.overview || m.overview }, m);
  }
  // ---------- temporadas y episodios ----------
  const eps = h('div', { class: 'eps' }), many = m.seasons.length > 1, name = h('strong', {}), count = h('small', { class: 'tally', role: 'status' }), whole = h('button', { onclick: () => markSeason() });
  const pickBtn = h('button', { class: 'season', 'aria-haspopup': 'dialog', 'aria-label': 'Cambiar de temporada', onclick: () => pickSeason() }, name, icon('next'));
  // En el móvil, el desplegable del propio teléfono; en la tele y el PC, un botón que abre la lista.
  const drop = many ? h('select', { 'aria-label': 'Temporada', onchange: e => season(+e.target.value) }, m.seasons.map(s => h('option', { value: s.n }, s.name))) : null;
  let pick = 0, now = null, list = [];
  const seen = v => store.seenOf(id)(v.id), out = v => !v.released || v.released <= new Date().toLocaleDateString('sv');
  function tally() {
    const n = list.filter(seen).length, can = list.filter(out); count.textContent = !list.length ? '' : n === list.length ? 'Temporada vista' : n ? `${n} de ${list.length} vistos` : `${list.length} episodios`;
    const all = can.length > 0 && can.every(seen); whole.hidden = !can.length; whole.replaceChildren(icon(all ? 'restart' : 'check'), all ? 'Quitar vistos' : 'Marcar temporada'); whole.setAttribute('aria-label', all ? 'Marcar la temporada como no vista' : 'Marcar la temporada como vista');
  }
  function flag(vs, on) { store.setSeen(id, vs.map(v => v.id), on); for (const r of eps.children) r.paint?.(); tally(); }
  function markSeason() { const can = list.filter(out), on = !can.every(seen); flag(can, on); toast(on ? `${now.name}: marcada como vista.` : `${now.name}: marcada como no vista.`); }
  function pickSeason() {
    const items = m.seasons.map(s => { const n = store.seenCount(id, s.n), c = s.count || 0; return h('button', { 'aria-pressed': String(s.n === now?.n), onclick: () => { if (Date.now() - born < 250) return; closeMenu(); season(s.n); } }, h('strong', {}, s.name), h('small', {}, c && n >= c ? '✓ Vista' : n ? `${n} de ${c}` : c ? `${c} episodio${c > 1 ? 's' : ''}` : '')); });
    const born = Date.now(); openMenu(pickBtn, 'Temporadas', '', []);
    popup.box.classList.add('seasonpop'); popup.box.firstChild.replaceChildren(h('h2', {}, 'Temporadas'), h('div', { class: 'seasongrid' }, items)); const at = items.find(b => b.getAttribute('aria-pressed') === 'true') || items[0]; at.focus({ preventScroll: true }); at.scrollIntoView({ block: 'center' });
  }
  const day = d => { const x = new Date(d + 'T12:00'); return isNaN(x) ? '' : x.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }); };
  function episode(v) {
    const small = h('small', {}), tick = h('button', { class: 'tick', onclick: () => flag([v], !seen(v)) }, icon('check')), still = h('span', { class: 'still' }, h('b', {}, v.episode), image(v.thumbnail));
    const a = h('a', { class: 'ep', href: titleHash(saved, v.id), 'aria-description': 'Mantén pulsado para marcar como visto' }, still, h('span', {}, h('strong', {}, `${v.episode}. ${v.title || 'Episodio'}`), small, h('span', { class: 'plot' }, v.overview)));
    const row = h('div', { class: 'epr' }, a, tick); let line = null;
    row.paint = () => { const on = seen(v), p = store.progress(v.id); row.classList.toggle('seen', on); small.textContent = [v.released && (out(v) ? '' : 'Se estrena el ') + day(v.released), on && 'Visto'].filter(Boolean).join(' · '); tick.setAttribute('aria-pressed', String(on)); tick.setAttribute('aria-label', `Marcar el episodio ${v.episode} como ${on ? 'no visto' : 'visto'}`); tick.title = on ? 'Marcar como no visto' : 'Marcar como visto'; line?.remove(); line = on ? null : bar(p); if (line) still.append(line); };
    onHold(a, () => { const on = seen(v), before = list.filter(x => x.episode <= v.episode && out(x)); openMenu(a, `${v.episode}. ${v.title || 'Episodio'}`, '', [[on ? 'Marcar como no visto' : 'Marcar como visto', () => { flag([v], !on); a.focus({ preventScroll: true }); }],
      ...(before.length > 1 && !before.every(seen) ? [['Marcar como vistos hasta aquí', () => { flag(before, true); a.focus({ preventScroll: true }); }]] : []), ['Cancelar', null]]); });
    row.paint(); return row;
  }
  async function season(n) {
    const me = ++pick; now = m.seasons.find(s => s.n === n); name.textContent = now.name; if (drop) drop.value = n; list = []; tally();
    eps.replaceChildren(busy('Cargando episodios…')); eps.scrollTop = 0;
    try { const vs = await m.loadSeason(n); if (me !== pick) return; list = vs; eps.replaceChildren(...vs.map(episode)); tally(); }
    catch (e) { if (me === pick) eps.replaceChildren(busy(e.message)); }
  }
  body.append(h('div', { class: 'seasonbar' }, many ? pickBtn : h('h2', {}, name), drop ? h('label', { class: 'pick' }, drop, icon('next')) : null, count, whole), eps);
  // Se abre por donde vas: la última temporada vista o, si ya está entera, la siguiente.
  const latest = Number(/^T(\d+) E/.exec(store.lastOf(id)?.sub || '')?.[1] ?? NaN), real = m.seasons.filter(s => s.n > 0), full = s => s.count && store.seenCount(id, s.n) >= s.count;
  const at = real.findIndex(s => s.n === latest), i = at >= 0 ? at : real.map(s => store.seenCount(id, s.n) > 0).lastIndexOf(true);
  season((i < 0 ? m.seasons[0] : full(real[i]) && real[i + 1] || real[i]).n);
}

function sources(mine, body, t, vid, sub, extra, show) {
  const from = ext.streamAddons(t.type, vid), out = h('div', { class: 'opts' }), filters = h('div', { class: 'chips' }), state = busy('Buscando fuentes…');
  body.append(h('h2', {}, 'Elige calidad'));
  if (!from.length) return body.append(note('Ningún addon cubre este título', 'Añade en Ajustes un addon que ofrezca vídeo, o abre tus archivos de AllDebrid.', link('#/ajustes', 'Añadir addon', 'main'), link('#/alldebrid', 'Mis archivos')));
  body.append(filters, out, state);
  const subs = ext.subtitles(t.type, vid).catch(() => []), all = [], start = document.activeElement;
  let only = '', left = from.length, closed = 0; const failed = [];
  function draw() {
    const kinds = [...new Set(all.map(x => x.q.res || 'Otras'))], held = document.activeElement;
    if (only && !kinds.includes(only)) only = '';
    filters.replaceChildren(...(kinds.length > 1 ? ['', ...kinds].map(k => h('button', { 'aria-pressed': only === k ? 'true' : 'false', onclick: () => { only = k; draw(); [...filters.children].find(c => c.textContent === (k || 'Todas'))?.focus(); } }, k || 'Todas')) : []));
    out.replaceChildren(...all.filter(x => !only || (x.q.res || 'Otras') === only).map(x => x.el));
    if (held !== document.activeElement && held?.isConnected) held.focus({ preventScroll: true });
    state.textContent = [left ? 'Buscando en más addons…' : all.length ? '' : 'No hay ninguna fuente que se pueda abrir.', closed ? `${closed} resultado${closed > 1 ? 's' : ''} no compatible${closed > 1 ? 's' : ''}: no ${closed > 1 ? 'son enlaces' : 'es un enlace'} de vídeo directo${closed > 1 ? 's' : ''}.` : '', ...failed].filter(Boolean).join(' ');
    // En la tele, el foco pasa a la primera fuente si aún no se ha tocado nada.
    if (tv && all.length && start?.closest?.('.menu') && document.activeElement === start) out.querySelector('.opt')?.focus({ preventScroll: true });
  }
  for (const a of from) ext.streams(a, t.type, vid).then(ss => {
    for (const s of ss) opens(s) && (!store.kid() || webUrl(s.url)) ? all.push({ q: quality(s), s, fit: fit(s) }) : closed++;
    for (const x of all) x.el = x.el || option(x.s, x.q, a.manifest.name, t, vid, sub, subs, extra, show);
    if (ss.some(s => !opens(s) && /demasiad|too many|rate.?limit/i.test([s.name, s.title, s.description].join(' ')))) failed.push(`${a.manifest.name} pide esperar unos minutos: ha recibido demasiadas consultas.`);
    all.sort((x, y) => x.fit - y.fit || x.q.rank - y.q.rank || y.q.bytes - x.q.bytes);
  }).catch(e => failed.push(`${a.manifest.name}: ${e.message}`)).finally(() => { left--; if (!left && !failed.length && t.type === 'movie') remember(t, all.length > 0); if (mine === turn) draw(); });
}
// Lo que necesita el reproductor. show: la ficha de la serie, para saber cuál es el siguiente episodio.
function mediaOf({ s, q, addon, t, vid, sub, subs, extra, show, page }) {
  return { ...extra, url: s.url, title: sub ? `${t.title} · ${sub}` : t.title, heading: t.title, episode: sub, vid, series: t.type === 'series', quality: [q.res, ...q.tags].filter(Boolean).join(' · '), key: vid, info: { ...t, sub: sub || t.year || 'Película', hash: titleHash(t, sub && vid) },
    headers: s.behaviorHints?.proxyHeaders?.request, subtitles: [...(s.subtitles || []), ...subs],
    next: show ? { auto: store.pref('autonext', true), peek: async () => { const ep = await after(show, vid); return ep && { label: epName(ep) }; }, find: () => follow({ s, q, addon, t, vid, extra, show, page }),
      open: async () => { const ep = await after(show, vid); if (ep && (!page || page.mine === turn)) { history.replaceState(history.state, '', titleHash(t, ep.id)); route(); } } } : null,
    // Si se han encadenado episodios, al salir se queda en la página del último.
    onclose: page && page.vid !== vid ? () => setTimeout(() => { if (page.mine === turn) { history.replaceState(history.state, '', titleHash(t, vid)); route(); } }) : null };
}
const epName = ep => `T${ep.season} E${ep.episode} · ${ep.title || ''}`;
// El episodio que va después de vid, si ya se ha estrenado.
async function after(show, vid) {
  const parts = vid.split(':'), guess = Number(parts[parts.length - 2]), num = Number(parts[parts.length - 1]), order = show.seasons.filter(x => x.n > 0).sort((a, b) => a.n - b.n), today = new Date().toLocaleDateString('sv');
  const at = order.findIndex(x => x.n === guess), eps = at < 0 ? [] : await show.loadSeason(order[at].n); let i = eps.findIndex(e => e.id === vid); if (i < 0) i = eps.findIndex(e => e.episode === num); if (i < 0) return null;
  let ep = eps[i + 1]; if (!ep && order[at + 1]) ep = (await show.loadSeason(order[at + 1].n))[0];
  return !ep || (ep.released && ep.released > today) ? null : ep;
}
async function follow({ s, q, addon, t, vid, extra, show, page }) {
  const ep = await after(show, vid); if (!ep) return null;
  const found = [], wait = (p, ms, other) => Promise.race([p.catch(() => other), new Promise(ok => setTimeout(ok, ms, other))]);
  await wait(Promise.allSettled(ext.streamAddons(t.type, ep.id).map(async a => { for (const x of await ext.streams(a, t.type, ep.id)) if (webUrl(x.url)) found.push({ s: x, q: quality(x), addon: a.manifest.name, fit: fit(x) }); })), 25000);
  // La fuente más parecida a la de ahora: mismo grupo, calidad, idioma y addon; después, tamaño parecido.
  const has = (x, k) => x.tags.includes(k), group = s.behaviorHints?.bingeGroup;
  const points = x => (group && x.s.behaviorHints?.bingeGroup === group ? 20 : 0) + (x.q.res === q.res ? 8 : 0) + ['Castellano', 'Latino', 'VOSE'].reduce((n, k) => n + (has(x.q, k) === has(q, k) ? 3 : 0), 0)
    + (x.addon === addon ? 3 : 0) + (x.fit > fit(s) ? -10 : 0) + (has(x.q, 'Dolby Vision') === has(q, 'Dolby Vision') ? 1 : 0);
  const best = found.map(x => ({ ...x, n: points(x), far: Math.abs(x.q.bytes - q.bytes) })).sort((a, b) => b.n - a.n || a.far - b.far)[0]; if (!best) return null;
  const subs = await wait(ext.subtitles(t.type, ep.id), 4000, []);
  return mediaOf({ ...best, t, vid: ep.id, sub: epName(ep), subs, extra: { ...extra, overview: ep.overview || extra.overview }, show, page });
}
function option(s, q, addon, t, vid, sub, subs, extra, show) {
  const page = webUrl(s.externalUrl) || (s.ytId && 'https://www.youtube.com/watch?v=' + enc(s.ytId)), direct = webUrl(s.url);
  const kids = [h('span', { class: 'res' }, q.res || 'Vídeo'), h('span', { class: 'what' }, h('strong', {}, [...q.tags, size(q.bytes)].filter(Boolean).join('  ·  ') || (s.name || 'Ver').split('\n')[0]),
    h('span', { class: 'plot' }, (s.description || s.title || s.name || '').replace(/\s*\n\s*/g, ' · ')), h('small', {}, [addon, !direct && 'se abre fuera de Nemo', direct && ['', 'puede salir sin sonido aquí', 'puede no abrirse aquí'][fit(s)]].filter(Boolean).join(' · ')))];
  if (!direct) return h('a', { class: 'opt src', href: page, target: '_blank', rel: 'noopener noreferrer' }, kids);
  return h('button', { class: 'opt src', onclick: async () => {
    const mine = turn, more = await Promise.race([subs, new Promise(r => setTimeout(r, 2500, []))]);
    if (mine !== turn || document.querySelector('.player')) return;
    start(mediaOf({ s, q, addon, t, vid, sub, subs: more, extra, show, page: show && { mine, vid } }));
  } }, kids);
}

// ---------- abrir un vídeo propio: un archivo del ordenador o un enlace directo ----------
const canOpen = () => !tv && !store.kid(), VIDEO = 'video/*,.mkv,.avi,.ts,.m2ts,.webm,.mov,.m4v,.mp4';
const short = t => { let a = 5381; for (const c of t) a = (a * 33 ^ c.charCodeAt(0)) >>> 0; return a.toString(36); };
function openFile(f) {
  if (!f || !canOpen()) return; closePlayer(); closeMenu(false);
  if (f.type && !/^(video|audio)\//.test(f.type) && !/\.(mkv|avi|ts|m2ts|webm|mov|m4v|mp4)$/i.test(f.name)) return toast('Eso no es un vídeo.');
  const title = f.name.replace(/\.[^.]+$/, ''); // hidden: conserva el punto, pero no sale en Inicio porque desde allí no se podría volver a abrir
  start({ url: fileUrl(f), file: true, title, key: 'archivo:' + short(f.name + f.size), quality: '', info: { title, hidden: true } });
}
function openLink(v) {
  const u = webUrl(v.trim()); if (!u) throw new Error('Pega una dirección que empiece por http o https.');
  const title = decodeURIComponent(new URL(u).pathname.split('/').pop() || new URL(u).host).replace(/\.[^.]+$/, '') || 'Vídeo';
  start({ url: u, title, key: 'enlace:' + short(u), quality: '', info: { title, hidden: true } });
}
function openBox() {
  const pickFile = h('input', { type: 'file', accept: VIDEO, hidden: true, onchange: e => { openFile(e.target.files[0]); e.target.value = ''; } }), url = h('input', { type: 'text', inputmode: 'url', autocomplete: 'off', placeholder: 'https://…', 'aria-label': 'Enlace directo del vídeo' });
  return [hand ? null : h('section', {}, h('h2', {}, 'Un vídeo de este aparato'), h('p', {}, 'Se reproduce aquí mismo, sin subirlo a ningún sitio.' + (matchMedia('(pointer:coarse)').matches ? '' : ' También puedes arrastrarlo a la ventana desde cualquier pantalla.')), pickFile, h('button', { class: 'main', onclick: () => pickFile.click() }, icon('film'), 'Elegir vídeo')),
    h('section', {}, h('h2', {}, 'Un enlace directo'), h('form', { class: 'line', onsubmit: e => { e.preventDefault(); try { openLink(url.value); } catch (x) { toast(x.message); } } }, url, h('button', { class: 'main' }, 'Ver'))),
    h('section', {}, h('h2', {}, 'Qué se puede ver'), h('p', {}, hand ? 'Cualquier formato que admita este móvil.' : native ? 'MP4, MKV, WebM y TS, con sonido AAC, Dolby, DTS o TrueHD. Los enlaces admiten además cualquier otro formato.' : 'MP4, MKV, WebM y TS, con sonido AAC, Dolby, DTS o TrueHD. La imagen en HEVC (H.265) depende del navegador y del equipo. Con un enlace, el servidor tiene que dejar que una web lea el archivo; si no lo permite, solo funciona lo que el navegador entienda por sí mismo.'))];
}
if (!tv) {
  let over = 0; const has = e => [...e.dataTransfer?.types || []].includes('Files') && canOpen(), show = on => document.body.classList.toggle('dropping', on);
  addEventListener('dragenter', e => { if (has(e)) { over++; show(true); } }); addEventListener('dragleave', e => { if (has(e) && --over <= 0) { over = 0; show(false); } });
  addEventListener('dragover', e => { if (has(e)) e.preventDefault(); });
  addEventListener('drop', e => { if (!has(e)) return; e.preventDefault(); over = 0; show(false); openFile(e.dataTransfer.files[0]); });
}
let opening = false;
async function playFile(f) {
  if (opening) return; opening = true; toast('Preparando el vídeo…');
  try {
    const u = await ad.unlock(f.link);
    start({ url: u.url, title: f.name, quality: quality({ name: f.name }).res, key: 'ad:' + f.link, info: { title: f.name, adLink: f.link }, streams: u.streams, convert: s => ad.converted(u.id, s) });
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

// El código de AllDebrid pendiente se guarda: si Android cierra Nemo mientras se confirma en el navegador, se termina de conectar al volver.
const pending = { get() { try { const p = JSON.parse(localStorage.getItem('nemo.pin')); return p?.until > Date.now() ? { ...p, expires_in: (p.until - Date.now()) / 1000 } : null; } catch { return null; } }, set(p) { try { p ? localStorage.setItem('nemo.pin', JSON.stringify(p)) : localStorage.removeItem('nemo.pin'); } catch { /* da igual */ } } };
async function finishPin() { const p = pending.get(); if (!p) return pending.set(null); if (store.secret('alldebrid') || store.kid()) return; try { const c = await ad.pinCheck(p); if (c.activated && c.apikey && !store.secret('alldebrid')) { pending.set(null); await store.setSecret('alldebrid', c.apikey); toast('AllDebrid conectado.'); if (here) route(); } } catch { /* ya se pedirá otro */ } }
async function waitPin(p, mine) {
  const end = Date.now() + p.expires_in * 1000;
  while (mine === turn && Date.now() < end) {
    await new Promise(r => { const go = () => { clearTimeout(t); document.removeEventListener('visibilitychange', back); r(); }, back = () => { if (!document.hidden) go(); }, t = setTimeout(go, 5000); document.addEventListener('visibilitychange', back); }); if (mine !== turn) return false;
    let c; try { c = await ad.pinCheck(p); } catch (e) { if (e instanceof NetError || !native) continue; throw e; } // sin red un momento, o con la app en segundo plano
    if (c.activated && c.apikey) { pending.set(null); await store.setSecret('alldebrid', c.apikey); return true; }
  }
  return false;
}

const setupState = () => ({ tmdb: !!store.secret('tmdb'), alldebrid: !!store.secret('alldebrid'), addons: ext.addons().map(a => a.manifest.name), profiles: store.profiles().map(({ id, name }) => ({ id, name })) });
// Abre la página para el móvil (una por pantalla) y atiende lo que llega. Devuelve su dirección.
let pairing = null;
function pair(mine, changed) {
  if (pairing?.mine === mine) { pairing.changed = changed; return pairing.url; }
  const url = native?.setupStart?.(); if (!url) return null;
  const me = pairing = { mine, url, changed }, done = () => { me.changed(); return setupState(); };
  let pin = null;
  const act = {
    state: setupState,
    tmdb: async v => { await tmdb.api('/configuration', {}, v); await store.setSecret('tmdb', v); toast('TMDB conectado.'); return done(); },
    addon: async v => { const { name } = await ext.install(v); toast(name + ' añadido.'); return { ...done(), added: name }; },
    photo: async v => {
      const { id, data } = JSON.parse(v), p = store.profiles().find(x => x.id === id); if (!p || !photo(data)) throw new Error('No se ha podido usar esa foto.');
      p.face = data; if (!store.saveProfile(p)) throw new Error('No queda sitio en la tele.'); toast('Foto de ' + p.name + ' guardada.'); drawSide(); return done();
    },
    backup: async () => ({ data: await encode(store.dump()) }),
    restore: async v => { store.restore(await decode(v)); toast('Perfiles recibidos.'); setTimeout(restart, 1500); return done(); },
    alldebrid: async () => {
      if (!pin) {
        pin = await ad.pinStart();
        waitPin(pin, mine).then(ok => { if (ok) { toast('AllDebrid conectado.'); done(); } }, e => toast(e.message)).finally(() => { pin = null; });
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
  return url;
}

// La tele recibe un vídeo de otro Nemo de la red. Se reproduce con su propio motor, y contesta con su estado al que lo ha enviado.
if (tv && native.castReply) globalThis.__castIn = (id, text) => {
  let out = {}; const box = () => document.querySelector('.player');
  try {
    const q = JSON.parse(text);
    if (q.action === 'play') {
      if (store.kid()) out = { refused: 'La tele está en un perfil infantil.' }; else if (choosing || !here) out = { refused: 'Elige antes un perfil en la tele.' };
      else { const m = q.media || {}; if (!webUrl(m.url)) out = { refused: 'El enlace no es válido.' }; else {
        closeMenu(false); closePlayer(); if (m.key && m.pos > 5) store.saveProgress(m.key, plainInfo(m.info), m.pos, Math.max(m.pos * 2, 600));
        play({ url: m.url, headers: m.headers, title: String(m.title || 'Vídeo'), heading: m.heading, episode: m.episode, logo: m.logo, overview: m.overview, quality: m.quality, vid: m.vid, series: !!m.series, subtitles: Array.isArray(m.subtitles) ? m.subtitles : [], key: m.key || '', info: plainInfo(m.info) }); sent = Date.now(); seen = { pos: 0, dur: 0 }; toast('Vídeo enviado desde otro dispositivo.');
      } }
    } else if (q.action === 'cmd') box()?.remote.cmd(q.name, +q.a || 0, +q.b || 0);
    const s = box()?.remote.state(); if (!out.refused) out = s ? { pos: s.pos, dur: s.dur, playing: s.playing, buffering: s.buffering, w: s.w, h: s.h, hdr: s.hdr, audio: (s.audio || []).map(slim), text: (s.text || []).map(slim) } : Date.now() - sent < 3000 ? { buffering: true, pos: 0, dur: 0 } : seen.dur && seen.pos > seen.dur - 8 ? { ...seen, ended: true } : { stopped: true, pos: seen.pos, dur: seen.dur };
    if (s) seen = { pos: s.pos, dur: s.dur };
  } catch (e) { out = { refused: e.message }; }
  native.castReply(id, JSON.stringify(out));
};
let sent = 0, seen = { pos: 0, dur: 0 }; const slim = ({ g, t, lang, label, mime, ch, forced, on }) => ({ g, t, lang, label, mime, ch, forced, on }), plainInfo = i => i && typeof i === 'object' ? { ...plain(i), sub: String(i.sub || ''), hash: /^#\/t\//.test(i.hash || '') ? i.hash : '' } : {};
globalThis.__lean = () => { tmdb.forget(); kept.clear(); }; // Android avisa de que falta memoria

// Tras cambiar los perfiles se empieza de cero, con la pregunta de quién está viendo.
function restart() { try { sessionStorage.removeItem('nemo.now'); } catch { /* da igual */ } history.replaceState(null, '', '#/'); location.reload(); }
const names = o => o.profiles.map(p => p.name).join(', ');
// Llega un enlace desde la página de la tele con sus perfiles.
async function receive(mine, data) {
  history.replaceState(history.state, '', '#/copia'); if (here) here.hash = location.hash;
  if (!data) return view.replaceChildren(note('No hay ninguna copia', 'Vuelve a escanear el código de la tele.', link('#/', 'Volver al inicio', 'main')));
  const o = store.checkDump(await decode(data)); if (mine !== turn) return;
  view.replaceChildren(note('Copiar los perfiles de la tele', `Vas a traer a este aparato: ${names(o)}. Sustituyen a los que hay aquí: ${names({ profiles: store.profiles() })}.`,
    h('button', { class: 'main', onclick: () => { try { store.restore(o); restart(); } catch (e) { toast(e.message); } } }, 'Sustituir'), link('#/', 'Cancelar')));
}
// La página de la tele pide los perfiles de este móvil.
function give(mine, to) {
  const url = tele(to || ''); if (!url) return view.replaceChildren(note('Ese enlace no es de tu tele', 'Vuelve a escanear el código de la tele.', link('#/', 'Volver al inicio', 'main')));
  view.replaceChildren(note('Enviar los perfiles a la tele', `Vas a enviar: ${names({ profiles: store.profiles() })}. Sustituyen a los que haya en la tele (${new URL(url).host}).`,
    h('button', { class: 'main', onclick: async () => { location.href = url + '#copia=' + await encode(store.dump()); } }, 'Enviar'), link('#/', 'Cancelar')));
}

// Solo en la tele: sirve una página en la red de casa para configurar todo desde el móvil.
function phone(mine) {
  const link2 = pair(mine, () => draw());
  if (!link2) return view.replaceChildren(note('No hay red local', 'Conecta la tele a la misma wifi que el móvil y vuelve a intentarlo.', h('button', { class: 'main', onclick: route }, 'Reintentar'), link('#/ajustes', 'Ajustes')));
  const url = link2;
  const state = h('ul', { class: 'state' });
  const draw = () => { const s = setupState(); state.replaceChildren(h('li', {}, 'AllDebrid: ' + (s.alldebrid ? 'conectado' : 'sin conectar')), h('li', {}, 'TMDB: ' + (s.tmdb ? 'conectado' : 'sin conectar')), h('li', {}, 'Addons: ' + (s.addons.join(', ') || 'ninguno'))); };
  view.replaceChildren(h('h1', {}, 'Configura con el móvil'), h('div', { class: 'pair' }, qr(url), h('div', { class: 'stack' },
    h('p', {}, 'Con el móvil en la misma wifi que la tele, abre la cámara y apunta al código. Podrás pegar tus addons y tu clave de TMDB, y conectar AllDebrid.'),
    h('p', { class: 'facts' }, url), state, h('div', { class: 'actions' }, link('#/', 'Listo', 'main'), link('#/ajustes', 'Ajustes')))));
  draw();
}

const THEMES = [['', 'Océano'], ['azul', 'Azul'], ['rojo', 'Rojo'], ['morado', 'Morado'], ['verde', 'Verde'], ['rosa', 'Rosa'], ['negro', 'Negro']];
function theme() {
  const root = document.documentElement, id = store.pref('theme', '');
  for (const k of ['--deep', '--raise', '--line', '--soft', '--glow', '--brass', '--on']) root.style.removeProperty(k);
  if (/^#[0-9a-f]{6}$/i.test(id)) { root.dataset.theme = 'propio'; for (const [k, v] of Object.entries(palette(id))) root.style.setProperty(k, v); }
  else id ? root.dataset.theme = id : delete root.dataset.theme;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--glow').trim();
}

// Colores listos, paleta y ajuste fino. En la tele se mueve con izquierda y derecha.
function colorPicker() {
  const now = () => store.pref('theme', ''), own = () => now().startsWith('#') ? now() : null;
  const presets = h('div', { class: 'swatches' }, THEMES.map(([id, name]) => h('button', { 'data-id': id, onclick: () => set(id) }, h('i', { 'data-theme': id || 'oceano' }), name)));
  const cells = [62, 72, 82].flatMap(l => Array.from({ length: 12 }, (_, i) => hex(i * 30, 85, l)));
  const grid = h('div', { class: 'palette' }, cells.map(c => h('button', { 'data-id': c, style: 'background:' + c, 'aria-label': 'Color ' + c, onclick: () => set(c) })));
  const start = hsl(own() || '#eab558'), slide = (name, max, value) => h('input', { type: 'range', min: 0, max, step: max > 100 ? 3 : 2, value, 'aria-label': name, oninput: () => set(hex(+tone.value, +force.value, +light.value), true) });
  const tone = slide('Tono', 357, start[0]), force = slide('Intensidad', 100, start[1]), light = slide('Claridad', 95, start[2]);
  const exact = tv ? null : h('input', { type: 'color', value: own() || '#eab558', 'aria-label': 'Elegir color exacto', oninput: e => set(e.target.value) }), code = h('output', {});
  function set(id, sliding) { store.setPref('theme', id); theme(); if (id.startsWith('#') && !sliding) [tone.value, force.value, light.value] = hsl(id); draw(); }
  function draw() {
    for (const b of [...presets.children, ...grid.children]) b.setAttribute('aria-pressed', b.dataset.id === now() ? 'true' : 'false');
    code.textContent = own() ? 'Color propio: ' + own() : ''; if (exact && own()) exact.value = own();
    tone.style.background = `linear-gradient(to right,${[0, 60, 120, 180, 240, 300, 357].map(x => hex(x, 85, 62)).join(',')})`;
    force.style.background = `linear-gradient(to right,${hex(+tone.value, 0, 65)},${hex(+tone.value, 100, 65)})`; light.style.background = `linear-gradient(to right,#000,${hex(+tone.value, +force.value, 50)},#fff)`;
  }
  draw();
  return h('div', { class: 'picker' }, presets, h('div', { class: 'halves' }, h('div', { class: 'stack' }, h('h3', {}, 'Paleta'), grid), h('div', { class: 'stack' }, h('h3', {}, 'Ajuste exacto'), h('div', { class: 'fine-tune' }, h('label', {}, 'Tono', tone), h('label', {}, 'Intensidad', force), h('label', {}, 'Claridad', light)), exact ? h('label', { class: 'exact' }, exact, 'Abrir el selector de color') : null, code)));
}

const TMDB_KEY = 'https://www.themoviedb.org/settings/api';
// ---------- torrents: solo navegador web ----------
async function torrentPage(mine) {
  if (native) return view.replaceChildren(h('h1', {}, 'Torrents'), note('Disponible en la web', 'La lectura de torrents está limitada a la versión web de Nemo.'));
  const magnet = h('input', { type: 'text', inputmode: 'url', autocomplete: 'off', placeholder: 'magnet:?xt=urn:btih:…', 'aria-label': 'Enlace magnet' });
  const pick = h('input', { type: 'file', accept: '.torrent,application/x-bittorrent', hidden: true });
  const status = h('p', { class: 'fine', role: 'status' }, 'Pega un magnet o selecciona un archivo .torrent.');
  const filesBox = h('div', { class: 'stack' });
  const stop = h('button', { hidden: true, onclick: () => { torrent.stopTorrent(); filesBox.replaceChildren(); stop.hidden = true; status.textContent = 'Torrent detenido.'; } }, 'Detener torrent');
  const showFiles = files => {
    filesBox.replaceChildren(h('section', { class: 'opts' }, h('h2', {}, 'Vídeos encontrados'), ...files.map(f =>
      h('button', { class: 'opt', onclick: () => {
        const url = torrentUrl(f), title = f.name.split('/').pop().replace(/\.[^.]+$/, '');
        play({ url, file: true, torrent: true, title, key: 'torrent:' + f.path + ':' + f.length,
          quality: quality({ name: f.name }).res, info: { title, hidden: true },
          onclose: () => { releaseTorrentUrl(url); torrent.stopTorrent(); } });
      } }, h('strong', {}, f.path || f.name), h('small', {}, size(f.length))))));
  };
  const load = async source => {
    if (!source) return;
    if (!torrent.supported()) { status.textContent = 'Este navegador no dispone de WebRTC.'; return; }
    filesBox.replaceChildren(); stop.hidden = false; status.textContent = 'Conectando con el torrent y leyendo sus metadatos…';
    try {
      const result = await torrent.addTorrent(source, s => {
        if (mine !== turn) return;
        const rate = s.speed ? ' · ' + size(s.speed) + '/s' : '';
        status.textContent = s.error || s.warning || ('Descargado ' + size(s.downloaded) + ' · ' + s.peers + ' peers' + rate);
      });
      if (mine !== turn) { torrent.stopTorrent(); return; }
      stop.hidden = false; status.textContent = result.files.length + ' vídeo(s) disponibles. La reproducción descarga los bloques que necesita.';
      showFiles(result.files);
    } catch (e) { if (mine === turn) status.textContent = e.message || 'No se ha podido abrir el torrent.'; }
  };
  const form = h('form', { class: 'line', onsubmit: e => { e.preventDefault(); load(magnet.value.trim()); } }, magnet, h('button', { class: 'main' }, 'Abrir magnet'));
  pick.addEventListener('change', () => { const f = pick.files?.[0]; pick.value = ''; if (f) load(f); });
  view.replaceChildren(h('h1', {}, 'Torrents'),
    h('section', {}, h('h2', {}, 'Enlace magnet'), h('p', {}, 'Pega un enlace magnet para buscar el torrent.'), form),
    h('section', {}, h('h2', {}, 'Archivo .torrent'), pick, h('button', { class: 'main', onclick: () => pick.click() }, icon('file'), 'Seleccionar archivo .torrent')),
    h('section', {}, status, stop), filesBox,
    h('p', { class: 'fine' }, 'Limitación del navegador: WebTorrent usa WebRTC. Solo encontrará peers compatibles con WebTorrent; los clientes BitTorrent tradicionales que usan únicamente TCP/UDP no se conectarán.'));
}

function settings(mine, part) {
  const again = () => mine === turn && settings(mine, part);
  const adBox = h('div', { class: 'box' });
  const adForm = () => {
    if (store.secret('alldebrid')) {
      const who = h('p', {}, 'Comprobando la cuenta…');
      adBox.replaceChildren(who, h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#/alldebrid' }, 'Ver mis archivos'), h('button', { onclick: async () => { await store.setSecret('alldebrid', ''); again(); } }, 'Desconectar')));
      ad.user().then(u => { who.textContent = `Conectado como ${u.username}. ${u.isPremium ? 'Premium hasta el ' + new Date(u.premiumUntil * 1000).toLocaleDateString('es-ES') + '.' : 'La cuenta no es premium.'}`; }, e => { who.textContent = e.message; });
    } else adBox.replaceChildren(h('p', {}, 'Recibirás un código para confirmar en la web de AllDebrid. Aquí no se escribe ninguna contraseña.'), h('button', { class: 'main', onclick: pin }, 'Conectar AllDebrid'));
  };
  async function pin() {
    adBox.replaceChildren(busy('Pidiendo un código…'));
    try {
      const p = pending.get() || await ad.pinStart(), site = webUrl(p.base_url) || 'https://alldebrid.com/pin/', full = webUrl(p.user_url) || site; pending.set({ pin: p.pin, check: p.check, base_url: p.base_url, user_url: p.user_url, until: Date.now() + p.expires_in * 1000 });
      // En un móvil la propia web de AllDebrid se abre con el código ya puesto: basta con confirmar y volver.
      if (hand || (!tv && matchMedia('(pointer:coarse)').matches)) adBox.replaceChildren(h('p', {}, 'Pulsa el botón, confirma en la web de AllDebrid y vuelve aquí. Se conecta solo.'), h('a', { class: 'btn main', href: full, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir AllDebrid y confirmar'), h('p', { class: 'fine' }, 'Si te pide un código: ', h('strong', { class: 'code' }, p.pin)), busy('Esperando tu confirmación…'));
      else adBox.replaceChildren(tv ? h('p', {}, 'Escanea el código con el móvil, o entra en ' + site.replace(/^https?:\/\//, '') + ' y escribe:') : h('p', {}, 'Entra en ', h('a', { href: full, target: '_blank', rel: 'noopener noreferrer' }, site.replace(/^https?:\/\//, '')), ' con el móvil o el PC y escribe:'),
        h('div', { class: 'pair' }, tv ? qr(full) : null, h('p', { class: 'pin' }, p.pin)), busy('Esperando tu confirmación…'));
      if (tv) adBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (await waitPin(p, mine)) { toast('AllDebrid conectado.'); return again(); }
      if (mine === turn) { pending.set(null); toast('El código ha caducado. Pide otro.'); adForm(); }
    } catch (e) { pending.set(null); if (mine === turn) { toast(e.message); adForm(); } }
  }
  adForm();
  const form = (label, hint, attrs, text, save) => {
    const input = h('input', { 'aria-label': label, placeholder: hint, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...attrs });
    return h('form', { class: 'line', onsubmit: async e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; try { toast(await save(v)); again(); } catch (x) { toast(x.message); } } }, input, h('button', { class: 'main' }, text));
  };
  const saveTmdb = async v => { await tmdb.api('/configuration', {}, v); await store.setSecret('tmdb', v); return 'TMDB conectado.'; };
  // Pegar con un toque: lee lo copiado solo al pulsar el botón, y lo guarda si TMDB lo acepta.
  const pasteTmdb = async () => { try { const v = (native?.clip ? native.clip() : await navigator.clipboard.readText()).trim(); if (!v) throw new Error('No hay nada copiado.'); if (!/^[\w.-]{20,}$/.test(v)) throw new Error('Lo copiado no parece una clave de TMDB.'); toast(await saveTmdb(v)); again(); } catch (e) { toast(e.name === 'NotAllowedError' ? 'El navegador no deja pegar. Mantén pulsado el cuadro y elige Pegar.' : e.message); } };
  const tm = () => store.secret('tmdb')
    ? [h('p', {}, 'Conectado.'), h('button', { onclick: async () => { await store.setSecret('tmdb', ''); again(); } }, 'Quitar clave')]
    : [h('p', {}, 'Carátulas, sinopsis y temporadas. La clave es gratuita: entra con tu cuenta de TMDB, cópiala y pégala aquí.'),
      tv ? h('div', { class: 'mini' }, qr(TMDB_KEY), h('p', {}, 'Escanéalo para abrir tu clave en el móvil: themoviedb.org/settings/api'))
        : h('a', { class: 'btn', href: TMDB_KEY, target: '_blank', rel: 'noopener noreferrer' }, 'Conseguir mi clave de TMDB'),
      !tv && (native?.clip || navigator.clipboard?.readText) ? h('button', { class: 'main', onclick: pasteTmdb }, icon('paste'), 'Pegar la clave copiada') : null,
      form('Clave de TMDB', 'Clave de TMDB', { type: 'password' }, 'Guardar', saveTmdb)].filter(Boolean);
  const addonList = h('div', { class: 'addons' });
  const drawAddons = () => addonList.replaceChildren(...ext.addons().map(a => h('div', { class: 'addon' }, h('div', {}, h('strong', {}, a.manifest.name), h('small', {}, [new URL(a.url).host, a.manifest.version].filter(Boolean).join(' · '))),
    h('button', { 'aria-label': 'Quitar ' + a.manifest.name, onclick: async () => { await ext.remove(a.url); drawAddons(); } }, 'Quitar'))));
  drawAddons();
  const state = h('ul', { class: 'state' }), drawState = () => { const s = setupState(); state.replaceChildren(h('li', {}, 'AllDebrid: ' + (s.alldebrid ? 'conectado' : 'sin conectar')), h('li', {}, 'TMDB: ' + (s.tmdb ? 'conectado' : 'sin conectar')), h('li', {}, 'Addons: ' + (s.addons.join(', ') || 'ninguno'))); };
  const kid = store.kid(), people = h('div', { class: 'box wide-box' });
  const remote = native?.setupStart && !kid && !hand ? pair(mine, () => { drawAddons(); adForm(); drawState(); if (people.idle) listPeople(); }) : null;
  const mobile = remote ? h('div', { class: 'mini' }, qr(remote + '#addons'), h('p', {}, 'Escanéalo con el móvil…')) : null;
  const panels = {
    personalizacion: ['Personalización', () => [h('div', { class: 'halves' }, sizable ? h('section', {}, h('h2', {}, 'Tamaño'), h('div', { class: 'swatches' }, SIZES.map(([w, name]) => h('button', { 'aria-pressed': store.pref(SIZE, 1440) === w ? 'true' : 'false',
      onclick: e => { const b = e.currentTarget; store.setPref(SIZE, w); scale(); [...b.parentElement.children].forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); } }, name)))): null,
      h('section', {}, h('h2', {}, kid ? 'Reproductor' : 'Menú y reproductor'), h('div', { class: 'switches' }, kid ? null : h('button', { class: 'switch', role: 'switch', 'aria-checked': String(store.pref('tab.alldebrid', true)), onclick: e => { const v = !store.pref('tab.alldebrid', true); store.setPref('tab.alldebrid', v); e.currentTarget.setAttribute('aria-checked', String(v)); drawTabs(); } },
        h('span', {}, h('strong', {}, 'AllDebrid en el menú'), h('small', {}, 'Si lo quitas, tus archivos siguen en Ajustes › Conectores')), h('i', {})), h('button', { class: 'switch', role: 'switch', 'aria-checked': String(store.pref('autonext', true)), onclick: e => { const v = !store.pref('autonext', true); store.setPref('autonext', v); kept.clear(); e.currentTarget.setAttribute('aria-checked', String(v)); } },
        h('span', {}, h('strong', {}, 'Siguiente episodio automático'), h('small', {}, 'Pasa solo al acabar, con la calidad y el idioma más parecidos')), h('i', {}))))),
      h('section', {}, h('h2', {}, 'Inicio'), h('p', {}, 'Elige lo que quieres ver en la pantalla de inicio.'), h('div', { class: 'switches' }, HOME.filter(([id]) => !kid || id !== 'addons').map(([id, name, text]) => h('button', { class: 'switch', role: 'switch', 'aria-checked': String(shows(id)),
        onclick: e => { const v = !shows(id); store.setPref('home.' + id, v); kept.clear(); e.currentTarget.setAttribute('aria-checked', String(v)); } }, h('span', {}, h('strong', {}, name), h('small', {}, text)), h('i', {}))))),
      h('section', {}, h('h2', {}, 'Color'), colorPicker())]],
    perfiles: ['Perfiles', () => { listPeople(); return h('section', {}, h('h2', {}, 'Perfiles'), h('p', {}, 'Cada perfil guarda sus colores, su Inicio, sus favoritos y lo que ha dejado a medias. Las cuentas y los addons son comunes.'), people); }],
    ...(tv ? { movil: ['Desde el móvil', () => { drawState(); return h('section', {}, h('h2', {}, 'Configurar desde el móvil'), remote
      ? h('div', { class: 'pair' }, qr(remote), h('div', { class: 'stack' }, h('p', {}, 'Con el móvil en la misma wifi que la tele, abre la cámara y apunta al código. Podrás conectar AllDebrid y TMDB, y enviar addons.'), h('p', {}, 'Deja esta pantalla abierta hasta terminar.'), h('p', { class: 'facts' }, remote), state))
      : h('p', {}, 'La tele no detecta la red local. Conéctala a la misma wifi que el móvil y vuelve a entrar en Ajustes.')); }] } : {}),
    addons: ['Addons', () => h('section', {}, h('h2', {}, 'Addons'), h('p', {}, 'Compatible con addons de Stremio que den enlaces de vídeo directos. Tú eliges cuáles, y respondes de tener derecho a ver lo que ofrecen.'),
      form('Dirección del addon', 'https://…/manifest.json', { type: 'text', inputmode: 'url' }, 'Añadir', async v => (await ext.install(v)).name + ' añadido.'), mobile, addonList)],
    conectores: ['Conectores', () => [h('section', {}, h('h2', {}, 'AllDebrid'), adBox), h('section', {}, h('h2', {}, 'TMDB'), tm()), remote ? h('div', { class: 'mini' }, qr(remote), h('p', {}, 'Escanéalo para conectar las dos cuentas desde el móvil.')) : null,
      h('p', { class: 'fine' }, store.encrypted() ? 'Tus claves y addons se guardan cifrados en este dispositivo.' : 'Aviso: aquí no se puede cifrar. Tus claves se guardan sin cifrar en este dispositivo.')]],
    ...(tv ? {} : { abrir: ['Abrir un vídeo', openBox] }),
    catalogo: ['Catálogo', () => h('section', {}, h('h2', {}, 'Catálogo'), h('p', {}, 'Si abres una película y ningún addon tiene nada que se pueda ver, deja de salir en Inicio durante 12 horas.'),
      h('button', { 'aria-pressed': store.pref('onlyPlayable', true) ? 'true' : 'false', onclick: e => { const on = !store.pref('onlyPlayable', true); store.setPref('onlyPlayable', on); kept.clear(); e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.textContent = 'Ocultar películas sin fuentes: ' + (on ? 'sí' : 'no'); } }, 'Ocultar películas sin fuentes: ' + (store.pref('onlyPlayable', true) ? 'sí' : 'no')),
      h('p', { class: 'fine' }, 'Nemo usa la API de TMDB, pero no está avalada ni certificada por TMDB. Tiempos de introducción de TheIntroDB (theintrodb.org) e IntroDB (introdb.app). En el navegador, los formatos de vídeo los lee Mediabunny (MPL-2.0).'))],
    versiones: ['Versiones', () => { const log = h('div', { class: 'log' }, busy('Cargando novedades…'));
      update.history().then(l => log.replaceChildren(...l.map((v, n) => { const text = update.notes(v.body); text.hidden = n > 0;
        const b = h('button', { class: 'ver', 'aria-expanded': n ? 'false' : 'true', onclick: () => { text.hidden = !text.hidden; b.setAttribute('aria-expanded', text.hidden ? 'false' : 'true'); } }, h('strong', {}, v.name), h('small', {}, [native?.version?.() === v.version && 'la que tienes', v.date].filter(Boolean).join(' · ')));
        return h('div', {}, b, text); })), e => log.replaceChildren(busy(e.message)));
      return h('section', {}, h('h2', {}, 'Versiones'), h('p', {}, native?.version ? 'Tienes Nemo ' + native.version() + '.' : 'En el navegador siempre tienes la última versión al volver a abrir Nemo.'),
        native?.version ? h('button', { class: 'main', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { if (!await update.check(true)) toast('Ya tienes la última versión.'); } catch (x) { toast(x.message); } b.disabled = false; } }, 'Buscar actualizaciones') : null, log); }],
  };
  // ---------- perfiles ----------
  function listPeople() {
    people.idle = true;
    people.replaceChildren(h('div', { class: 'persons' }, store.profiles().map(p => h('button', { class: 'person', onclick: async () => { const boss = store.adminOf(p); if (await unlock(boss && boss.id !== store.profile().id ? boss : p) !== null) editPerson(p); } }, face(p.face), h('span', {}, h('strong', {}, p.name), h('small', {}, [p.kid ? `Infantil, hasta ${p.kid} años` : 'Normal', p.kid && store.adminOf(p) && 'administra ' + store.adminOf(p).name, p.kid && store.limitToday(p) != null && `hoy ${store.limitToday(p) ? long(store.limitToday(p)) : 'sin vídeo'}`, p.pin && 'con PIN', p.id === store.profile().id && 'en uso'].filter(Boolean).join(' · '))), h('small', {}, 'Editar')))),
      h('div', { class: 'actions' }, h('button', { class: 'main', onclick: () => editPerson(null) }, icon('plus'), 'Añadir perfil'), store.profiles().length > 1 ? h('button', { onclick: () => who(true) }, 'Cambiar de perfil') : null),
      ...(remote ? [h('div', { class: 'mini' }, qr(remote + '#perfiles'), h('p', {}, 'Escanéalo con el móvil para poner fotos, o para copiar los perfiles de la tele al móvil o al revés.'))] : [backupBox()]));
  }
  // Copia en un archivo y, en el programa de PC, también directa con la tele.
  function backupBox() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { let o; try { o = JSON.parse(await f.text()); } catch { o = null; } swap(store.checkDump(o)); } catch (x) { toast(x.message); } } });
    const swap = o => openMenu(load, 'Sustituir los perfiles', `La copia trae: ${names(o)}. Se borran los de ahora: ${names({ profiles: store.profiles() })}.`, [['Cancelar', null], ['Sustituir', () => { try { store.restore(o); restart(); } catch (x) { toast(x.message); } }]]);
    const load = h('button', { onclick: () => file.click() }, 'Cargar una copia');
    const out = () => { const u = URL.createObjectURL(new Blob([JSON.stringify(store.dump())], { type: 'application/json' })); h('a', { href: u, download: 'nemo-perfiles.json' }).click(); setTimeout(() => URL.revokeObjectURL(u), 1e4); };
    const where = h('input', { 'aria-label': 'Dirección de la tele', placeholder: 'http://192.168.…', autocomplete: 'off', spellcheck: 'false' });
    const talk = async q => { const url = tele(where.value.trim()); if (!url) throw new Error('Copia la dirección tal como sale en la tele, en Ajustes › Desde el móvil.'); let a; try { a = JSON.parse((await http(url + '/api', { method: 'POST', text: JSON.stringify(q), timeout: 50000 })).text); } catch { throw new Error('La tele no responde. Deja el código QR en pantalla.'); } if (a.error) throw new Error(a.error); return a; };
    const safely = f => async () => { try { await f(); } catch (x) { toast(x.message); } };
    return h('div', { class: 'box backup card2' }, h('h2', {}, 'Copiar los perfiles'), h('p', {}, 'Guarda perfiles, favoritos y lo que está a medias para llevarlos a otro aparato. No incluye claves ni addons.'),
      h('div', { class: 'actions' }, h('button', { onclick: out }, 'Guardar una copia'), load, file),
      native?.open ? [h('p', {}, 'O directamente con la tele: escribe la dirección que sale en ella, en Ajustes › Desde el móvil.'), where,
        h('div', { class: 'actions' }, h('button', { onclick: safely(async () => swap(store.checkDump(await decode((await talk({ action: 'backup' })).data)))) }, 'Traer de la tele'), h('button', { onclick: safely(async () => { await talk({ action: 'restore', value: await encode(store.dump()) }); toast('Perfiles enviados a la tele.'); }) }, 'Enviar a la tele'))]
        : h('p', { class: 'fine' }, 'Para copiarlos desde la tele o hacia ella, escanea el código que sale en la tele, en Ajustes › Desde el móvil.'));
  }
  function editPerson(old) {
    people.idle = false;
    const p = { name: '', face: Object.keys(FACES)[store.profiles().length % 8], ...old }, only = old && !old.kid && store.profiles().filter(x => !x.kid).length === 1;
    const name = h('input', { value: p.name, maxlength: 20, placeholder: 'Nombre', 'aria-label': 'Nombre del perfil', autocomplete: 'off' }), big = h('div', { class: 'big' });
    const faces = h('div', { class: 'faces' }), kinds = h('div', { class: 'swatches' }), pins = h('div', { class: 'box' }), kidNote = h('p', { class: 'fine' });
    const safe = h('section', { class: 'card2' }, h('h2', {}, 'PIN'), h('p', {}, 'Cuatro cifras para entrar en este perfil. Evita que los niños salgan del suyo.'), pins);
    const pickFace = id => { p.face = id; draw(); };
    faces.append(...Object.keys(FACES).map((id, i) => h('button', { 'data-id': id, 'aria-label': 'Dibujo ' + (i + 1), onclick: () => pickFace(id) }, face(id))));
    const file = tv ? null : h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, onchange: async e => { const f = e.target.files[0]; if (f) try { pickFace(await shrink(f)); } catch { toast('No se ha podido usar esa foto. Prueba con otra.'); } } });
    kinds.append(...[[0, 'Normal'], [7, 'Infantil, hasta 7'], [12, 'Infantil, hasta 12']].map(([v, t]) => h('button', { 'data-v': v, disabled: v && only ? true : null, onclick: () => { p.kid = v; if (v) delete p.pin; else { delete p.limit; delete p.days; } draw(); } }, t)));
    // Administrador y horarios del perfil infantil.
    const adults = store.profiles().filter(x => !x.kid && x.id !== old?.id); if (p.admin == null) p.admin = store.profile().kid ? adults[0]?.id : store.profile().id;
    const bosses = h('div', { class: 'swatches bosses' }, adults.map(x => h('button', { type: 'button', 'data-v': x.id, onclick: () => { p.admin = x.id; draw(); } }, face(x.face), x.name))), bossNote = h('p', { class: 'fine' });
    const today = h('div', { class: 'today' }), showToday = () => { const m = old?.kid ? store.limitToday(p) : null; if (today.hidden = m == null) return;
      const seen = Math.max(0, store.usedToday(old.id) / 60), rest = Math.max(0, Math.ceil(m - store.usedToday(old.id) / 60));
      today.replaceChildren(h('div', {}, h('small', {}, 'Hoy'), h('strong', {}, rest ? `Le ${rest === 1 ? 'queda' : 'quedan'} ${long(rest)}` : 'Ya no le queda tiempo'), h('span', { class: 'meter' }, h('i', { style: `width:${rest ? Math.max(2, Math.min(100, rest / (rest + seen) * 100)) : 0}%` }))),
        h('button', { type: 'button', onclick: () => { store.addUse(Math.min(0, m * 60 - store.usedToday(old.id)) - 1800, old.id); toast('30 minutos más para hoy.'); showToday(); today.querySelector('button').focus({ preventScroll: true }); } }, 'Dar 30 min más')); };
    const timing = [h('section', { class: 'card2' }, h('h2', {}, 'Tiempo de vídeo'), h('p', {}, 'Cuánto puede ver al día. Al acabarse, el vídeo se para.'), today, dayPicker(p, showToday)),
      h('section', { class: 'card2' }, h('h2', {}, 'Administrador'), h('p', {}, 'Solo esta persona puede cambiar este perfil o dar más tiempo.'), bosses, bossNote)]; showToday();
    async function setPin() { const pin = await pinPad('Elige un PIN de 4 cifras', async () => ''); if (!pin) return; const again = await pinPad('Repite el PIN', async x => x === pin ? '' : 'No coincide con el primero.'); if (again) { p.pin = await lock(pin); draw(); } }
    function draw() {
      big.replaceChildren(face(p.face)); [...faces.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === p.face))); [...kinds.children].forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === (p.kid || 0)))); timing.forEach(x => { x.hidden = !p.kid; }); safe.hidden = !!p.kid; kidNote.hidden = !p.kid; [...bosses.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === p.admin)));
      const boss = adults.find(x => x.id === p.admin); bossNote.textContent = boss && !boss.pin ? `${boss.name} no tiene PIN. Pónselo en su perfil: sin él, cualquiera puede entrar y cambiar esto.` : '';
      const held = pins.contains(document.activeElement);
      kidNote.replaceChildren('Solo salen títulos con edad conocida y adecuada. No ve AllDebrid, addons ni conectores.', store.profiles().some(x => !x.kid && !x.pin && x.id !== p.id && x.id !== p.admin) ? ' Pon también un PIN a los demás perfiles normales: sin él, se puede entrar en ellos.' : '');
      pins.replaceChildren(...[h('div', { class: 'actions' }, h('button', { onclick: setPin }, p.pin ? 'Cambiar PIN' : 'Poner PIN'), p.pin ? h('button', { onclick: () => { delete p.pin; draw(); } }, 'Quitar PIN') : null)]);
      for (const b of [...faces.children, ...kinds.children, ...pins.querySelectorAll('button')]) b.type = 'button'; // que no envíen el formulario
      if (held) pins.querySelector('button')?.focus({ preventScroll: true });
    }
    function save(e) {
      e?.preventDefault(); p.name = name.value.trim(); if (!p.name) { toast('Escribe un nombre para el perfil.'); return name.focus(); }
      const mineNow = old && p.id === store.profile().id, wasKid = store.kid(), done = store.saveProfile(p); if (!done) return toast('No queda sitio para guardar el perfil.');
      toast(old ? 'Perfil guardado.' : 'Perfil creado.'); drawSide(); if (mineNow && wasKid !== store.kid()) return enterAs(p.id); listPeople(); people.querySelector('button').focus();
    }
    const erase = b => openMenu(b, 'Eliminar ' + p.name, 'Se borran sus favoritos, su «Seguir viendo» y sus ajustes. No se puede deshacer.', [['Cancelar', null], ['Eliminar perfil', () => { const now = p.id === store.profile().id; store.removeProfile(p.id); toast('Perfil eliminado.'); if (now) return enterAs(store.profiles().find(x => !x.kid).id); listPeople(); people.querySelector('button').focus(); }]]);
    people.replaceChildren(h('form', { class: 'editor', onsubmit: save },
      h('div', { class: 'cols' }, h('div', { class: 'cards2' }, h('section', { class: 'card2' }, h('h2', {}, old ? 'Perfil' : 'Perfil nuevo'), h('div', { class: 'who-is' }, big, name), h('h3', {}, 'Imagen'), faces,
        tv ? h('p', { class: 'fine' }, 'Para poner una foto, guarda el perfil y escanea el código con el móvil.') : h('div', {}, file, h('button', { type: 'button', onclick: () => file.click() }, 'Elegir una foto')),
        h('h3', {}, 'Tipo de perfil'), kinds, only ? h('p', { class: 'fine' }, 'Tiene que quedar al menos un perfil normal.') : null, kidNote), timing[1]), h('div', { class: 'cards2' }, safe, timing[0])),
      h('div', { class: 'actions save' }, h('button', { class: 'main' }, 'Guardar'), h('button', { type: 'button', onclick: () => { listPeople(); people.querySelector('button').focus(); } }, 'Cancelar'), old && !only ? h('button', { type: 'button', onclick: e => erase(e.currentTarget) }, 'Eliminar perfil') : null)));
    draw(); if (tv) scrollTo(0, 0); (old ? people.querySelector('.faces button') : name).focus({ preventScroll: true });
  }
  if (kid) for (const k of Object.keys(panels)) if (!['personalizacion', 'versiones'].includes(k)) delete panels[k];
  if (!panels[part]) part = 'personalizacion';
  const panel = h('div', { class: 'panel' }), menu = h('nav', { class: 'parts', 'aria-label': 'Apartados de Ajustes' }, Object.entries(panels).map(([id, [name]]) => h('button', { 'data-part': id, onclick: () => open(id) }, name)));
  function open(id) {
    part = id; history.replaceState(history.state, '', '#/ajustes/' + id); if (here) here.hash = location.hash;
    [...menu.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.part === id ? 'true' : 'false'));
    panel.replaceChildren(...[panels[id][1]()].flat().filter(Boolean)); if (tv) scrollTo(0, 0);
  }
  view.replaceChildren(h('h1', {}, 'Ajustes'), h('div', { class: 'prefs' }, menu, panel));
  open(part);
}

// ---------- navegación ----------
// Cada pantalla visitada se guarda tal cual para volver a ella con Atrás en el mismo punto.
history.scrollRestoration = 'manual';
const kept = new Map(); let here = null, serial = 0;
const plays = store.stamp;
function leave() {
  if (!here) return;
  const p = here.page; let el = document.activeElement; if (!view.contains(el)) el = here.touched?.isConnected ? here.touched : null;
  if (!['', 'series', 'peliculas', 'genero', 'universo', 'buscar', 'alldebrid', 't'].includes(p)) return;
  kept.set(here.n, { hash: here.hash, page: p, mine: turn, el, y: scrollY, nodes: [...view.childNodes], rows: view.matches('.rows'), ficha: document.documentElement.classList.contains('ficha'),
    slid: [...view.querySelectorAll('.row,.opts,.eps,.chips,.cats')].map(e => [e, e.scrollLeft, e.scrollTop]), seen: plays() });
  if (kept.size > 8) kept.delete(kept.keys().next().value);
}
view.addEventListener('click', e => { if (here) here.touched = e.target.closest('a,button'); }, true);
function comeBack(k) {
  turn = k.mine; view.classList.toggle('rows', k.rows); document.documentElement.classList.toggle('ficha', k.ficha);
  view.replaceChildren(...k.nodes); remark();
  let el = k.el;
  if (k.rows && k.seen !== plays()) { // se ha visto algo entretanto: solo se rehace esa fila
    const old = view.querySelector('.watching'), l = here.page ? [] : unfinished(), key = old?.contains(el) ? el.item?.key : null, fresh = l.length ? resumeShelf(l) : null;
    if (old) fresh ? old.replaceWith(fresh) : old.remove(); else if (fresh) (view.querySelector('.shelf') || view.lastChild)?.before(fresh);
    if (key) el = [...fresh?.querySelectorAll('.card') || []].find(c => c.item.key === key) || fresh?.querySelector('.card') || null;
  }
  view.querySelectorAll('.shelf').forEach(s => { if (s.load && s.querySelector('.busy')) near.observe(s); });
  k.slid.forEach(([e, x, y]) => { e.scrollLeft = x; e.scrollTop = y; });
  scrollTo(0, k.y); view.querySelector('.hero')?.wake?.();
  if (el?.isConnected) { el.focus({ preventScroll: true }); if (tv && k.rows) nav.on.focus(el); }
}
// Perfil infantil con límite: cuánto vídeo le queda hoy, siempre a la vista junto a su dibujo.
const leftBox = h('span', { class: 'quota', role: 'status' });
function showLeft() {
  const s = store.timeLeft(), m = Math.max(0, Math.ceil(s / 60)), t = [m >= 60 && Math.floor(m / 60) + ' h', (m % 60 || !m) && m % 60 + ' min'].filter(Boolean).join(' '), key = s === Infinity ? '' : t;
  leftBox.hidden = !key; if (leftBox.dataset.t === key) return; leftBox.dataset.t = key; leftBox.classList.toggle('few', m <= 10);
  leftBox.replaceChildren(...(m ? [h('span', {}, m === 1 ? 'Te queda' : 'Te quedan'), h('strong', {}, t)] : [h('strong', {}, 'Se acabó por hoy')]));
}
new MutationObserver(showLeft).observe(document.documentElement, { attributeFilter: ['class'] }); setInterval(showLeft, 15000); // al cerrar un vídeo, y al cambiar de día
function drawSide() {
  showLeft();
  const p = store.profile(), many = store.profiles().length > 1;
  document.getElementById('side').replaceChildren(leftBox, h('button', { class: 'me', 'aria-label': (many ? 'Cambiar de perfil. ' : 'Perfiles. ') + p.name, title: p.name, onclick: () => many ? who(true) : go('#/ajustes/perfiles') }, face(p.face)),
    canOpen() ? h('a', { class: 'round wide roomy', href: '#/ajustes/abrir', 'aria-label': 'Abrir un vídeo', title: 'Abrir un vídeo' }, icon('film')) : '',
    h('a', { class: 'round wide', href: '#/ajustes', 'aria-label': 'Ajustes', 'aria-current': here?.page === 'ajustes' ? 'page' : null }, icon('gear')));
}
function drawTabs() {
  const now = href => href === '#/' + here.page ? 'page' : null;
  document.getElementById('nav').replaceChildren(h('a', { class: 'round wide', href: '#/buscar', 'aria-label': 'Buscar', 'aria-current': now('#/buscar') }, icon('search')),
    h('div', { class: 'tabs' }, tabs.filter(([href]) => href !== '#/alldebrid' || (!store.kid() && store.pref('tab.alldebrid', true))).map(([href, t, c, i]) => h('a', { href, class: c, 'aria-label': i ? t : null, 'aria-current': now(href) }, i ? icon(i) : t))));
}
function route() {
  closePlayer(); closeMenu(false); native?.setupStop?.(); leave(); clearSpot(); clearTimeout(heroTimer); view.classList.remove('rows'); document.documentElement.classList.remove('ficha');
  const [p = '', ...r] = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  if (here?.page === 'torrent' && p !== 'torrent') torrent.stopTorrent();
  const known = history.state?.n, n = known ?? ++serial, back = known != null && here && known < here.n; serial = Math.max(serial, n);
  if (known == null) { history.replaceState({ n }, ''); for (const k of kept.keys()) if (k > n) kept.delete(k); }
  here = { n, page: p, hash: location.hash };
  const mine = turn = ++unique, saved = back ? kept.get(n) : null;
  drawTabs();
  drawSide();
  if (saved && saved.hash === location.hash && (p !== 't' || saved.seen === plays())) return comeBack(saved);
  scrollTo(0, 0);
  if (tv && p !== 't' && p !== '' && !document.querySelector('#bar').contains(document.activeElement)) document.querySelector('#bar [aria-current]')?.focus({ preventScroll: true });
  const run = { '': home, series: m => browse(m, 'series'), peliculas: m => browse(m, 'movie'), genero: genrePage, universo: worldPage, buscar: search, lista: list, t: detail, torrent: torrentPage, alldebrid: debrid, ajustes: settings, movil: phone, copia: receive, enviar: give }[store.kid() && ['alldebrid', 'movil', 'copia', 'enviar'].includes(p) ? '' : p] || home;
  Promise.resolve().then(() => run(mine, ...r)).catch(e => { if (mine === turn) view.replaceChildren(note('No se ha podido cargar', e.message, h('button', { class: 'main', onclick: route }, 'Reintentar'), link('#/', 'Inicio'))); });
}
globalThis.__back = () => { const cp = document.querySelector('.castpop'); if (cp) { cp.back(); return true; } if (closeMenu() || backPlayer() || closeWho() || update.close()) return true; if (choosing) return false; if (tv && scrollY > 150) { toTop(); return true; } if (location.hash.replace(/^#\/?/, '')) { history.length > 1 ? history.back() : go('#/'); return true; } return false; };
addEventListener('keydown', e => { if (e.key === 'Escape' && !document.fullscreenElement) closeMenu() || closeWho() || update.close(); });

// Muchas teles declaran 960 puntos de ancho; se dibuja sobre 1440 (o lo elegido) y se ajusta a la pantalla.
// En el PC lo hace la ventana; en el móvil, la escala de la página. En un navegador de escritorio ya está Ctrl +.
const sizable = tv || hand || !!native?.zoom || (!native?.media && matchMedia('(pointer:coarse)').matches);
const SIZE = hand ? 'size' : 'width'; // el del móvil va aparte: el guardado antes de la 1.0.37 era para la vista de tele
const SIZES = [[1600, 'Pequeño'], [1440, 'Normal'], [1200, 'Grande']], real = innerWidth;
function scale() {
  const w = store.pref(SIZE, 1440), z = ((tv ? real : 1440) / w).toFixed(4);
  if (native?.zoom) return native.zoom(+z);
  if (hand) {
    // El WebView de Android necesita el ancho escrito: sin él dibuja la página a 980 puntos y se sale de la pantalla. Cambia al girar.
    const m = document.querySelector('meta[name=viewport]'), v = w === 1440 ? 'width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover' : `width=${Math.round(screen.width / z)},initial-scale=${z},minimum-scale=${z},maximum-scale=${z},user-scalable=no,viewport-fit=cover`;
    if (m.content !== v) m.content = v; return;
  }
  if (!tv) { document.querySelector('meta[name=viewport]').content = w === 1440 ? 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover' : `initial-scale=${z},minimum-scale=${z},maximum-scale=${z},user-scalable=no,viewport-fit=cover`; return; }
  document.querySelector('meta[name=viewport]').content = `width=${w},initial-scale=${z},minimum-scale=${z},maximum-scale=${z},user-scalable=no`;
}
if (tv) document.documentElement.classList.add('tv', 'clear'); else if (hand) document.documentElement.classList.add('clear'); // clear: el vídeo de Android va detrás de la página
if (tv || (sizable && store.pref(SIZE, 1440) !== 1440)) scale();
if (hand) addEventListener('resize', scale);
// Safari ignora user-scalable=no: el pellizco se para aquí. El tamaño se elige en Ajustes.
for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
store.openVault().then(() => {
  nav.start();
  addEventListener('hashchange', () => { if (here || !choosing) route(); });
  // Pulsar el apartado en el que ya estás no cambia de pantalla: conserva su sitio en el historial y sube arriba.
  addEventListener('popstate', () => { if (here && !history.state && location.hash === here.hash) { history.replaceState({ n: here.n }, ''); if (!tv) scrollTo({ top: 0, behavior: 'smooth' }); } });
  // Con varios perfiles se pregunta al abrir la app, pero no al recargar.
  let now = null; try { now = JSON.parse(sessionStorage.getItem('nemo.now')); } catch { /* da igual */ }
  if (store.profiles().length < 2) enterAs(store.profiles()[0].id); else if (store.profiles().some(p => p.id === now)) enterAs(now); else who(false);
  window.__nemoReady = true;
  update.start(); finishPin();
});
if (!native && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
