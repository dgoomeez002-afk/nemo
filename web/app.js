import { h, toast, webUrl, size, qr, icon } from './lib/dom.js';
import { native, onTv, NetError, http } from './lib/http.js';
import { encode, decode, tele } from './lib/backup.js';
import * as store from './lib/store.js';
import * as tmdb from './lib/tmdb.js';
import * as ad from './lib/alldebrid.js';
import { fileUrl } from './lib/web-media.js';
import * as ext from './lib/addons.js';
import { play, closePlayer, backPlayer, openOut, iOS, saveInVlc } from './lib/player.js';
import * as nav from './lib/nav.js';
import { quality } from './lib/quality.js';
import { filesOf } from './lib/mine.js';
import { visible, remember, opens } from './lib/available.js';
import { palette, hsl, hex } from './lib/color.js';
import * as update from './lib/update.js';
import { fit } from './lib/probe.js';
import { look, paper, trailer, tall, labels, side as sideBar, LOOKS, WIDTHS, RADII, FONDOS } from './lib/look.js';
import * as trakt from './lib/trakt.js';
import * as sync2 from './lib/sync.js';
import * as enlace from './lib/enlace.js';
import * as pad from './lib/pad.js';
import { PHONE_MOVIL, TEXTO_BOTON, ENLACE_AYUDA, TEXTO_AYUDA } from './boton.js';
import { FACES, face, photo, shrink, lock, opens as pinOpens } from './lib/profiles.js';

const view = document.getElementById('view'), enc = encodeURIComponent, tv = onTv, hand = !!native?.load && !onTv; // hand: la app en un móvil Android
if (hand) document.documentElement.classList.add('hand');
const go = hash => { location.hash = hash; }, iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const titleHash = (t, vid) => `#/t/${enc(t.type)}/${enc(t.id)}${vid ? '/' + enc(vid) : ''}`;
const shuffleBtn = () => h('button', { class: 'chipbtn', onclick: () => { kept.clear(); route(); } }, icon('restart'), 'Cambiar títulos'), offBtn = () => h('button', { class: 'chipbtn', onclick: e => offBox(e.currentTarget) }, icon('sliders'), 'Lo que no me interesa');
const plain = ({ type, id, title, year, poster, background, thumb }) => ({ type, id, title, year, poster, background, thumb });
const tabs = [['#/buscar', 'Buscar', 'narrow', 'search'], ['#/', 'Inicio', null, null, 'home'], ['#/series', 'Series', 'wide', null, 'tele'], ['#/peliculas', 'Películas', 'wide', null, 'reel'], ['#/lista', 'Favoritos', null, null, 'heart'], ['#/alldebrid', 'AllDebrid', 'big', null, 'cloud'], ['#/descargas', 'Descargas', null, null, 'save']]; // big: en el móvil va dentro de Descargas
let turn = 0, unique = 0; // descarta respuestas de una pantalla que ya se ha cerrado

const image = (src, cls) => webUrl(src) ? h('img', { src, alt: '', loading: 'lazy', decoding: 'async', class: cls, onerror: e => e.target.remove() }) : null;
const note = (title, text, ...actions) => h('div', { class: 'note' }, h('h2', {}, title), h('p', {}, text), actions.length ? h('div', { class: 'actions' }, actions) : null);
const busy = text => h('p', { class: 'busy' }, text);
const link = (href, text, cls) => h('a', { href, class: 'btn ' + (cls || '') }, text);
const bar = p => p?.dur ? h('span', { class: 'prog' }, h('i', { style: `width:${Math.min(100, p.pos / p.dur * 100)}%` })) : null;

const facts = m => h('p', { class: 'facts' }, [m.type === 'series' ? 'Serie' : m.type === 'movie' ? 'Película' : null, ...(m.genres || []), m.year, m.runtime].filter(Boolean).join('  ·  '), m.age ? h('span', { class: 'age' }, m.age) : null, m.rating ? h('span', { class: 'star' }, '★ ' + m.rating) : null);
const logo = m => webUrl(m.logo) ? h('img', { class: 'logo', src: m.logo, alt: m.title, onerror: e => e.target.replaceWith(m.title) }) : m.title;

// Imagen de la carátula. Con una dirección propia de pósters se prueba primero esa; si falla, la de siempre.
function cover(t, up) {
  const base = up ? t.poster : t.thumb || t.background || t.poster, own = up && store.pref('card.url', ''), n = /^tmdb:(\d+)$/.exec(t.id)?.[1] || (/^tt\d+$/.test(t.id) ? t.id : ''); if (!own || !n) return image(base);
  const src = webUrl(own.replace(/\{(id|id_type|type)\}/g, (_, k) => enc({ id: n, id_type: n.startsWith('tt') ? 'imdb' : 'tmdb', type: t.type === 'series' ? 'series' : 'movie' }[k]))); if (!src) return image(base);
  return h('img', { src, alt: '', loading: 'lazy', decoding: 'async', onerror: e => { const o = image(base); o ? e.target.replaceWith(o) : e.target.remove(); } });
}
const logoNear = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; logoNear.unobserve(e.target); const a = e.target; tmdb.logoOf(a.item).then(src => { if (src) a.querySelector('.art b')?.replaceChildren(h('img', { class: 'cardlogo', src, alt: '', onerror: x => x.target.replaceWith(a.item.title) })); }); }), { rootMargin: '200px' });
const nameOf = t => h('span', { class: 'name' }, t.title, t.year ? h('small', {}, t.year) : null);
function card(t, force) {
  const up = (force === true || tall()) && t.poster;
  const a = h('a', { class: up ? 'card tall' : 'card', 'aria-label': t.title, href: titleHash(t), 'data-spot': true }, h('span', { class: 'art' }, up ? h('span', { class: 'ghost' }, t.title) : null, cover(t, up), up ? null : h('b', {}, t.title)), up ? nameOf(t) : null);
  a.item = t; if (!up && store.pref('card.logo', false) && store.secret('tmdb')) logoNear.observe(a); return withMenu(a);
}
// ---------- menú de una carátula: mantener OK o el dedo, clic derecho o el botón ⋯ ----------
function marks(el) { // corazón si es favorita, ✓ si la película ya se ha visto
  const { fav, seen, late } = store.flags(), id = el.item.id, on = [fav.has(id) && 'hearted', late.has(id) && 'later', el.item.type === 'movie' && seen.has(id) && 'check'].filter(Boolean), k = on.join(), old = el.querySelector('.flags');
  if ((old?.dataset.k || '') === k) return; old?.remove(); if (k) el.querySelector('.art')?.append(h('span', { class: 'flags', 'data-k': k }, on.map(x => { const i = icon(x); if (x === 'hearted') i.classList.add('love'); return i; })));
}
const remark = () => { for (const c of view.querySelectorAll('.card')) if (c.menu) marks(c); };
function withMenu(el, drop) {
  el.menu = true; marks(el); el.setAttribute('aria-description', 'Mantén pulsado para ver más opciones');
  onHold(el, at => titleMenu(el, at, drop), true);
  if (!tv) el.append(h('span', { class: 'more', title: 'Más opciones', onclick: e => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); titleMenu(el, { x: r.left, y: r.bottom + 4 }, drop); } }, icon('more')));
  return el;
}
function setFav(t) { const on = store.toggleList(plain(t)); for (const [k, v] of kept) if (v.page === 'lista') kept.delete(k); toast(on ? 'Añadida a favoritos.' : 'Quitada de favoritos.'); if (on) offerSaga(t, 'fav'); return on; }
function setLater(t) { const on = store.toggleLater(plain(t)); toast(on ? 'Apuntada para ver más tarde.' : 'Quitada de Ver más tarde.'); if (on) offerSaga(t, 'late'); return on; }
// «No me interesa»: solo ese título, o todo su género.
function nope(el, t) {
  const sweep = bad => { const all = [...view.querySelectorAll('.card')].filter(c => c.item && !c.closest('.watching,.favs')), i = all.indexOf(el), out = new Set(all.filter(bad)), next = all.slice(i).find(c => !out.has(c)) || all.find(c => !out.has(c)); for (const c of out) c.remove(); if (!el.isConnected) next?.focus({ preventScroll: true }); kept.clear(); };
  const hide = () => { store.setNope(t, true); sweep(c => c.item.id === t.id && c.item.type === t.type); toast(t.title + ' no volverá a salir.'); }, kinds = tmdb.kindsOf(t); if (!kinds.length) return hide();
  openMenu(el, '¿Qué no te interesa?', 'Deja de salir en Inicio, Películas y Series. Se cambia en Ajustes › Inicio.', [['Solo ' + t.title, hide], ...kinds.slice(0, 4).map(([k, name]) => ['Todo: ' + name, () => { store.setPref('off.' + k, true); sweep(c => c.item.kinds && !tmdb.wanted(c.item)); toast('Ya no saldrá: ' + name + '.'); }]), ['Cancelar', null]]);
}
function titleMenu(el, at, drop) {
  const t = el.item, born = Date.now(), half = t.key ? t : store.resumeOf(t.id), ep = /^T\d+ E\d+/.exec(half?.sub || '')?.[0], fav = store.inList(t.id), movie = t.type === 'movie' && !t.adLink, seen = movie && store.flags().seen.has(t.id), page = titleHash(t);
  const late = store.inLater(t.id), offList = (page, tab) => { if (here.page !== page || (/\/tarde$/.test(here.hash) ? 'tarde' : '') !== tab) return; const next = el.nextElementSibling || el.previousElementSibling; el.remove(); next ? next.focus() : route(); }; // en su lista, desaparece
  const act = (face, name, fn, back) => h('button', { onclick: () => { if (Date.now() - born < 250) return; closeMenu(back); fn(); } }, icon(face), name);
  const last = act('close', 'Cancelar', () => {}, true), rows = [
    half ? act('play', ep ? 'Seguir con ' + ep : 'Seguir viendo', () => t.adLink || t.key ? el.click() : go(half.hash)) : null,
    t.adLink ? null : act('info', 'Ver ficha', () => go(page)),
    t.adLink ? null : act(fav ? 'hearted' : 'heart', fav ? 'Quitar de favoritos' : 'Añadir a favoritos', () => {
      setFav(t); remark(); if (fav) offList('lista', '');
    }, true),
    t.adLink ? null : act(late ? 'close' : 'later', late ? 'Quitar de Ver más tarde' : 'Ver más tarde', () => { setLater(t); remark(); if (late) offList('lista', 'tarde'); }, true),
    movie ? act(seen ? 'restart' : 'check', seen ? 'Marcar como no vista' : 'Marcar como vista', () => { store.setSeen(t.id, [t.id], !seen, false); sync2.seen('movie', t.id, [t.id], !seen); if (!seen && half) { store.dropProgress(half.key); if (drop) return drop('Marcada como vista.'); } remark(); toast(seen ? 'Marcada como no vista.' : 'Marcada como vista.'); }, true) : null,
    t.adLink || drop || store.kid() ? null : act('eyeoff', 'No me interesa', () => nope(el, t), true),
    half && movie ? act('restart', 'Ver desde el principio', () => { store.dropProgress(half.key); sync2.gone(half); go(half.hash); }) : null,
    drop ? act('close', 'Quitar de Inicio', () => drop()) : null].filter(Boolean);
  openMenu(el, t.title, '', []);
  const box = popup.box, acts = h('div', { class: 'acts' }, rows, last), poster = image(t.poster || t.thumb || t.background, 'mini-poster'); box.classList.add('tmenu');
  box.firstChild.replaceChildren(h('div', { class: 'thead' }, poster || '', h('div', {}, h('h2', {}, t.title), h('p', {}, [t.type === 'series' ? 'Serie' : movie ? 'Película' : '', t.year || half?.year].filter(Boolean).join(' · ')))), acts);
  // Con ratón se abre donde está el puntero, sin salirse de la pantalla aunque luego crezca.
  const place = () => { const p = box.firstChild, z = p.getBoundingClientRect(), k = z.width / p.offsetWidth || 1; p.style.left = Math.max(12, Math.min(at.x, innerWidth - z.width - 12)) / k + 'px'; p.style.top = Math.max(12, Math.min(at.y, innerHeight - z.height - 12)) / k + 'px'; };
  const free = at && !tv && innerWidth > 900; if (free) { box.classList.add('at'); place(); }
  rows[0].focus({ preventScroll: true });
  if (!store.kid() && store.secret('tmdb') && String(t.id).startsWith('tmdb:')) tmdb.meta(t.type, t.id).then(m => { if (!m?.trailer || popup?.box !== box) return; last.before(tube(m.trailer, m.title, 'Ver tráiler')); if (free) place(); }, () => {});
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
const tidy = l => { const now = new Date().toLocaleDateString('sv'), hide = store.pref('home.out', false); return visible(l).filter(t => (!hide || !t.date || t.date <= now) && tmdb.wanted(t) && !store.isNope(t)); };
const moreOf = new Map();
function lazyShelf(name, load, mine, up, draw = card) {
  const s = shelf(name, busy('Cargando…')), had = new Set(); let page = 1, more = false;
  const add = l => l.filter(t => !had.has(t.type + t.id) && had.add(t.type + t.id)).map((t, i) => draw(t, up, i));
  s.load = async () => {
    try {
      const items = tidy(await load(1)); if (mine !== turn) return; const endless = store.pref('home.endless', false) && load.length > 0;
      items.length ? s.lastChild.replaceChildren(...add(items.slice(0, endless ? 100 : 30))) : s.remove();
      // «Ver más»: la misma fila en una página entera que sigue cargando.
      if (load.length > 0 && items.length > 5 && !s.classList.contains('found')) { moreOf.set(name, load); const to = '#/fila/' + enc(name); s.firstChild.append(h('a', { class: 'seeall', href: to, tabindex: '-1' }, 'Ver más')); if (!endless) s.lastChild.append(h('a', { class: 'card world seecard' + (tall() || up === true ? ' tall' : ''), href: to, 'aria-label': 'Ver más de ' + name }, h('span', { class: 'art' }, h('b', {}, 'Ver más')))); }
      // Catálogo infinito: al acercarse al final de la fila se pide la página siguiente.
      if (endless) s.lastChild.addEventListener('scroll', async () => {
        const r = s.lastChild; if (more || page >= 25 || r.scrollLeft < r.scrollWidth - r.clientWidth * 2.2) return; more = true;
        try { const l = add(tidy(await load(++page))); r.append(...l); more = !l.length; } catch { page--; setTimeout(() => { more = false; }, 4000); }
      }, { passive: true });
    } catch (e) { if (mine === turn) s.lastChild.replaceChildren(busy(e.message)); }
  };
  near.observe(s);
  return s;
}
// Qué se ve en Inicio: se elige en Ajustes › Personalización.
const LISTS = ['trend', 'pmovie', 'pseries', 'tmovie', 'tseries'];
const HOME = [['cats', 'Categorías', 'Botones para ir a cada género'], ['watching', 'Seguir viendo', 'Lo que has dejado a medias'], ['fresh', 'Episodios nuevos', 'De las series que sigues'], ['lista', 'Favoritos', 'Lo que has marcado con el corazón'], ['tarde', 'Ver más tarde', 'Lo que has apuntado para otro día'], ['worlds', 'Universos', 'Marvel, Pixar, Star Wars…'], ['sagas', 'Sagas', 'Harry Potter, Indiana Jones, Matrix…'], ['top10', 'Top 10 de hoy', 'Lo más visto hoy en TMDB'], ['similar', 'Porque viste…', 'Títulos parecidos a lo último que has visto'], ['trec', 'Recomendadas para ti (Trakt)', 'Según tu cuenta de Trakt'], ['tmes', 'Más vistas este mes (Trakt)', 'Las que más ve la gente en Trakt'],
  ['trend', 'Tendencias de la semana', 'Películas y series que suben esta semana'], ['pmovie', 'Películas populares', 'Las que más se buscan ahora'], ['pseries', 'Series populares', 'Las que más se buscan ahora'], ['tmovie', 'Películas mejor valoradas', 'Las de mejor nota de siempre'], ['tseries', 'Series mejor valoradas', 'Las de mejor nota de siempre'], ['addons', 'Filas de tus addons', 'Los catálogos que traen tus addons']];
const HOMEKID = [...HOME.filter(([id]) => ['cats', 'watching', 'fresh', 'lista', 'tarde', 'worlds', 'similar'].includes(id)), ['popular', 'Películas y series para tu edad']];
const shows = id => store.pref('home.' + id, LISTS.includes(id) ? store.pref('home.popular', true) : true);
// Filas en el orden elegido. Las que no están en lo guardado, porque son nuevas, van donde les toca de serie.
function homeRows() {
  const all = store.kid() ? HOMEKID : HOME, base = tv ? [...all.slice(1), all[0]] : all, saved = store.pref('home.order', '').split(',').map(id => base.find(x => x[0] === id)).filter(Boolean); if (!saved.length) return base;
  const out = [...saved]; base.forEach((x, i) => { if (!out.includes(x)) { const p = out.indexOf(base[i - 1]); out.splice(p + 1, 0, x); } }); return out;
}
const unfinished = () => shows('watching') ? store.watching() : [];

// Aparece solo si hay algo: así Inicio no da saltos con una fila vacía.
function freshShelf(mine) {
  const s = shelf('Episodios nuevos', []); s.hidden = true;
  tmdb.fresh(store.following(), store.opened).then(l => {
    if (mine !== turn || !l.length) return;
    s.lastChild.replaceChildren(...l.map(t => { const c = card(t); c.href = titleHash(t, t.vid); c.setAttribute('aria-label', `${t.title}, ${t.label}, nuevo`); const n = c.querySelector('.name') || c.querySelector('b'); n.querySelector('small')?.remove(); n.classList.add('keep'); n.append(h('small', { class: 'fresh' }, t.label + ' · Nuevo')); return c; }));
    s.hidden = false; if (spotFor && document.activeElement?.closest('.shelf')) nav.on.focus(document.activeElement);
  }, () => {});
  return s;
}

// Una tarjeta por saga o estudio; dentro está todo lo suyo.
const WORLDORDER = () => { const all = tmdb.worlds(), l = store.pref('world.order', '').split(',').map(id => all.find(w => w.id === id)).filter(Boolean); return [...l, ...all.filter(w => !l.includes(w))]; }, worldOn = id => store.pref('world.' + id, !tmdb.WORLDS.find(w => w.id === id)?.extra);
function worldShelf(mine) {
  const list = WORLDORDER().filter(w => worldOn(w.id)); if (!list.length) return null;
  const s = shelf('Universos', list.map(w => {
    const art = h('span', { class: 'art' }, h('b', {}, w.name)), a = h('a', { class: 'card world', 'data-spot': true, href: '#/universo/' + w.id }, art);
    a.item = { title: w.name, overview: 'Películas y series de ' + w.name + '.', adLink: true };
    a.load = () => tmdb.worldArt(w.id).then(v => { if (!v || mine !== turn) return; const pic = image(v.thumb || v.background); if (pic) art.prepend(pic); a.item.background = v.background; if (spotFor === a.item) backdrop(v.background); }, () => {});
    near.observe(a); return a;
  }));
  return s;
}
// Universos al lado de la portada: las filas se ajustan al hueco para que ninguna quede cortada.
function whole(s) {
  const row = s.querySelector('.row'), fit = () => {
    const cs = getComputedStyle(row), gap = parseFloat(cs.rowGap) || 10, room = row.clientHeight - parseFloat(cs.paddingTop) * 2, cols = cs.gridTemplateColumns.split(' ').length, all = Math.ceil(row.children.length / cols); if (room < 60) return;
    const n = Math.max(1, Math.min(all, Math.floor((room + gap) / ((tv ? 84 : 100) + gap)))); row.style.gridAutoRows = (room - gap * (n - 1)) / n + 'px'; s.classList.toggle('deeper', all > n);
  };
  new ResizeObserver(fit).observe(row); row.addEventListener('scroll', () => s.classList.toggle('atend', row.scrollTop + row.clientHeight > row.scrollHeight - 8), { passive: true });
}
// ---------- sagas ----------
const PLACE = { fav: 'favoritos', late: 'Ver más tarde' }, sagaData = store.sagaData;
// Al guardar una película que es de una saga se pregunta si se guarda entera. Con la saga ya guardada, no.
async function offerSaga(t, where) {
  if (t.type !== 'movie' || !/^tmdb:/.test(t.id) || store.kid() || !store.secret('tmdb')) return; const at = location.hash, when = Date.now();
  try {
    const m = await tmdb.meta('movie', t.id); if (!m?.saga?.id || store.sagaIn(m.saga.id, where)) return;
    const s = await tmdb.saga(m.saga.id); if (s.movies.length < 2 || popup || location.hash !== at || Date.now() - when > 6000 || document.querySelector('.player')) return;
    openMenu(document.activeElement, 'Es de la saga ' + s.name, `Son ${s.movies.length} películas. ¿Guardas también la saga en ${PLACE[where]}? Verás cuántas llevas y cuál te toca.`, [['Solo esta película', null], ['Toda la saga', () => { store.setSaga(sagaData(s), where, true); toast(`Saga ${s.name} guardada.`); if (here.page === 'lista') route(); }]]);
  } catch { /* sin conexión: se queda solo la película */ }
}
// Una saga guardada: cuántas llevas vistas y la que toca.
function savedSaga(x) {
  const { seen, all, next } = store.sagaState(x), count = `${seen} de ${all} vistas`, say = next ? (seen ? 'Sigue con ' : 'Empieza por ') + next.title : seen === all ? 'Entera' : 'Falta por estrenar'; if (!tall()) { const a = sagaLink(x); a.querySelector('b').append(h('small', {}, count + ' · ' + say)); return a; }
  // Con las carátulas en vertical, la saga también.
  const art = h('span', { class: 'art' }, h('span', { class: 'many' }, `Saga · ${seen} de ${all}`)), put = src => { const p = image(src); if (p) art.prepend(p); }; if (x.poster) put(x.poster); else tmdb.saga(x.id).then(s => { if (s.poster) { x.poster = s.poster; store.keepSaga(x); put(s.poster); } }, () => {});
  const a = h('a', { class: 'card tall sagatall', 'data-spot': true, href: '#/saga/' + x.id, 'aria-label': 'Saga ' + x.name + '. ' + count }, art, h('span', { class: 'name keep' }, x.name, h('small', {}, say))); a.item = { title: x.name, overview: count + '. ' + say + '.', adLink: true, background: x.background }; return a;
}
const savedSagas = where => store.sagas().filter(x => x[where] && (where === 'fav' || store.sagaState(x).seen < x.films.length)).map(savedSaga); // de Ver más tarde sale al terminarla
const sagaLink = x => {
  const art = h('span', { class: 'art' }, h('b', {}, x.name)), a = h('a', { class: 'card world saga', 'data-spot': true, href: '#/saga/' + x.id }, art), put = v => { const pic = image(v.thumb || v.background); if (pic) art.prepend(pic); if (v.n) art.append(h('span', { class: 'many' }, v.n + ' películas')); Object.assign(a.item, { background: v.background, overview: v.overview }); if (spotFor === a.item) backdrop(v.background); };
  a.item = { title: x.name, overview: x.overview || '', adLink: true }; if (!x.row) { put(x); return a; }
  a.load = () => tmdb.sagaCard(x).then(v => { if (!v.id) return a.remove(); a.href = '#/saga/' + v.id; put(v); }, () => {}); near.observe(a); return a;
};
function sagaShelf() {
  const l = tmdb.sagas(); if (!l.length) return null;
  const s = shelf('Sagas', [...tmdb.mix(l).slice(0, 14).map(sagaLink), h('a', { class: 'card world', href: '#/sagas' }, h('span', { class: 'art' }, h('b', {}, 'Ver todas')))]); return s;
}
function sagasPage(mine) {
  const all = h('div', { class: 'grid' }, tmdb.sagas().map(sagaLink)), out = h('div', {}, all); let timer, ask = 0;
  if (!all.children.length) return view.replaceChildren(note('Sagas', 'No están disponibles en un perfil infantil.', link('#/', 'Inicio', 'main')));
  const look2 = async q => { const me = ++ask; if (!q) return out.replaceChildren(all); try { const l = await tmdb.findSagas(q); if (me !== ask || mine !== turn) return; out.replaceChildren(l.length ? h('div', { class: 'grid' }, l.map(sagaLink)) : busy('No hay ninguna saga con ese nombre.')); } catch (e) { if (me === ask) toast(e.message); } };
  const input = h('input', { type: 'search', placeholder: 'Buscar una saga', 'aria-label': 'Buscar una saga', autocomplete: 'off', oninput: () => { clearTimeout(timer); timer = setTimeout(() => look2(input.value.trim()), 400); } });
  view.replaceChildren(h('h1', {}, 'Sagas'), h('div', { class: 'line sagafind' }, input), out); if (tv) all.firstChild.focus({ preventScroll: true });
}
async function sagaPage(mine, id) {
  view.replaceChildren(busy('Cargando…')); const s = await tmdb.saga(id); if (mine !== turn) return; if (!s.movies.length) return view.replaceChildren(note('No hay nada que mostrar', 'TMDB no tiene películas de esta saga.', link('#/sagas', 'Ver las sagas', 'main')));
  const data = sagaData(s), { seen: done, next } = store.sagaState(data);
  const saver = (where, face, name) => { const b = h('button', { onclick: () => { const on = !store.sagaIn(s.id, where); store.setSaga(data, where, on); paint(); toast(on ? `Saga guardada en ${PLACE[where]}.` : `Saga quitada de ${PLACE[where]}.`); } }), paint = () => { const on = store.sagaIn(s.id, where); b.setAttribute('aria-pressed', on); b.replaceChildren(icon(on ? 'check' : face), name); }; paint(); return b; };
  const acts = store.kid() ? null : h('div', { class: 'actions' }, next ? h('a', { class: 'btn main', href: titleHash({ type: 'movie', id: next.id }) }, icon('play'), (done ? 'Te toca: ' : 'Empezar por ') + next.title) : null, saver('fav', 'heart', 'Favoritos'), saver('late', 'later', 'Ver más tarde'));
  view.replaceChildren(h('h1', {}, s.name), h('p', { class: 'sagainfo' }, [s.movies.length + (s.movies.length > 1 ? ' películas, por orden de estreno' : ' película'), done && `Has visto ${done}`].filter(Boolean).join(' · ') + '.'), ...(acts ? [acts] : []), found('', s.movies)); view.querySelector('.found h2')?.remove();
  if (tv) view.querySelector('.card')?.focus({ preventScroll: true });
}
// ---------- géneros que no interesan ----------
function offBox(from) {
  const state = () => tmdb.KINDS.map(([k]) => store.pref('off.' + k, false)).join(), was = state();
  drawer(from, 'Lo que no me interesa', 'Lo que enciendas deja de salir en Inicio, Películas y Series. Al buscar sigue apareciendo todo.', h('div', { class: 'lines' }, tmdb.KINDS.map(([k, name]) => sw('off.' + k, name, k === 'anime' ? 'Animación japonesa.' : '', false)), store.nopeCount() ? lin('Títulos ocultos', 'Vuelven a salir al pulsar aquí.', () => String(store.nopeCount()), b => { store.clearNope(); kept.clear(); b.remove(); toast('Vuelven a salir.'); }) : null));
  popup.done = () => { if (state() === was) return; kept.clear(); if (['', 'series', 'peliculas', 'fila'].includes(here?.page)) route(); };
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
function start(media) { if (store.pref('play.out', false) && !tv && !store.kid() && !media.file && (native?.open || iPhone)) return openOut(media.url, media.title); store.timeLeft() <= 0 ? timeUp(() => start(media)) : play({ ...media, onnext: start, timeup: timeUp }); }
function timeUp(more) {
  const me = store.profile(), admin = store.adminOf(me), locks = admin?.pin ? [admin] : store.profiles().filter(p => !p.kid && p.pin), boss = admin?.pin ? admin.name : 'una persona mayor', none = store.limitToday(me) === 0 && store.usedToday() <= 0;
  openMenu(document.activeElement || document.body, none ? 'Hoy no toca ver vídeos' : 'Se acabó el tiempo de hoy', locks.length ? (admin?.pin ? admin.name : 'Una persona mayor') + ' puede dar más tiempo con su PIN.' : 'Podrás ver más otro día.', [
    ['Cerrar', () => { closePlayer(true); }],
    ...(locks.length ? [['Dar 30 minutos más', async () => { if (await unlock({ name: boss, pin: locks }) !== null) { store.addUse(Math.min(0, store.timeLeft()) - 1800); more(); } else if (document.querySelector('.player,.mini-player')) timeUp(more); }]] : [])]);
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
  closePlayer(true); // lo que se veía en pequeño es del perfil anterior: se guarda en el suyo
  const started = !!here;
  store.useProfile(id); try { sessionStorage.setItem('nemo.now', JSON.stringify(id)); } catch { /* da igual */ }
  if (choosing) { choosing.box.remove(); choosing = null; }
  tmdb.forget(); trakt.forget(); kept.clear(); here = null; theme(); look(); if (sizable) scale();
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
  const up = tall() && webUrl(x.poster), b = h('button', { class: up ? 'card tall' : 'card', 'aria-label': x.title, 'data-spot': true }, h('span', { class: 'art' }, up ? cover(x, true) : image(x.thumb || x.background || x.poster), up ? null : h('b', {}, x.title), bar(x)), up ? h('span', { class: 'name' }, x.title) : null);
  b.item = x;
  const s = h('div', { class: 'resume' + (up ? ' up' : '') }, b, h('small', { class: 'under' }, ep ? ep + ' · ' : '', h('span', { class: 'lq' }, 'Quedan '), left + ' min'));
  function drop(said) {
    const row = s.closest('.shelf'), near = (s.nextElementSibling || s.previousElementSibling)?.querySelector('.card'), other = near || row?.nextElementSibling?.querySelector('.card') || view.querySelector('.hero a') || document.querySelector('#nav [aria-current]');
    store.hideProgress(x.key); sync2.gone(x); s.remove(); if (!near) row?.remove(); else if (row.last === b) row.last = near;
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
const sheet2 = (src, mode) => { if (here) here.paper = [src, mode]; paper(src, mode); };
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
  if (rail() && el.closest('#bar')) return true; // el menú lateral siempre está a la vista: la página no se mueve
  if (el.closest('.overlay')) return false; // en una ventana encima se desplaza su propia lista
  if (document.documentElement.classList.contains('ficha')) { // solo se desplaza la lista, nunca la ficha
    const list = el.closest('.opts,.eps'), row = el.closest('.row,.chips');
    if (list) { const a = el.getBoundingClientRect(), b = list.getBoundingClientRect(); list.scrollTo({ top: list.scrollTop + a.top - b.top - (b.height - a.height) / 2, behavior: nav.glide() }); if (row && list.contains(row)) row.scrollTo({ left: el.offsetLeft - 100, behavior: nav.glide() }); }
    else row?.scrollTo({ left: el.offsetLeft - 100, behavior: nav.glide() });
    return true;
  }
  const s = el.closest('.shelf'), t = el.item;
  if (!s || !s.parentElement.matches('#view.rows') || innerWidth < 900) {
    if (spotFor) clearSpot();
    const top = tv && view.matches('.rows') && el.closest('.hero,#bar,.beside'), tiles = el.closest('.beside .row');
    if (!top) return false; if (tiles) tiles.scrollTo({ top: el.offsetTop - (tiles.clientHeight - el.offsetHeight) / 2, behavior: nav.glide() });
    view.querySelector('.hero')?.paint?.(); scrollTo({ top: 0, behavior: nav.glide() });
    return true;
  }
  s.last = el;
  const row = s.querySelector('.row'), pad = parseFloat(getComputedStyle(row).paddingLeft), box = el.closest('.resume') || el;
  row.scrollTo({ left: row.scrollLeft + box.getBoundingClientRect().left - row.getBoundingClientRect().left - pad, behavior: nav.glide() });
  // La fila en la que estás y la siguiente se ven enteras; el texto del título se queda con el hueco de arriba.
  let below = s.nextElementSibling; while (below && !below.getClientRects().length) below = below.nextElementSibling;
  const tallest = s.offsetHeight, more = below ? Math.max(tallest, below.offsetHeight) + parseFloat(getComputedStyle(view).rowGap || 18) : 0, cut = Math.round(Math.max(200, Math.min(innerHeight * .58, innerHeight - tallest - (more || tallest + 18) - 16))), root = document.documentElement;
  root.style.setProperty('--cut', cut + 'px'); root.classList.toggle('tight', cut < 385); root.classList.toggle('tiny', cut < 300);
  // Sin portada encima, la primera fila no puede bajar sola: se le hace sitio al texto del título.
  let to = scrollY + s.getBoundingClientRect().top - cut;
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
let barFrom = null, sideFrom = null; const rail = () => document.documentElement.dataset.bar === 'lado' && innerWidth > 900;
nav.on.step = (key, el) => {
  const panel = key === 'ArrowLeft' && el.closest?.('.panel');
  if (panel && !el.matches('input:not([readonly])')) { // desde un apartado de Ajustes se vuelve a su nombre, no al que quede más cerca
    const a = el.getBoundingClientRect(), side = [...panel.querySelectorAll('a[href],button,input')].some(x => { const b = x.getBoundingClientRect(); return b.width && b.right <= a.left + 4 && b.top < a.bottom && b.bottom > a.top; });
    if (!side) { document.querySelector('.parts [aria-pressed=true]').focus(); return true; }
  }
  if (!document.querySelector('.overlay')) {
    // En la ficha, de los botones de la izquierda se pasa al episodio donde estabas, al que toca ver o al primero; y en las fuentes, a la primera.
    if (key === 'ArrowRight' && el.closest?.('.duo>.side')) {
      const list = [...el.closest('.duo').querySelectorAll('.stack:not([hidden])>.eps,.stack:not([hidden])>.opts:not(.infos)')].find(x => x.getClientRects().length), rows = list ? [...list.querySelectorAll('a.ep,.opt')] : [], due = view.querySelector('.cont')?.getAttribute('href');
      const to = rows.includes(sideFrom) ? sideFrom : rows.find(x => due && x.getAttribute('href') === due) || rows[0]; if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest', behavior: nav.glide() }); return true; }
    }
    if (key === 'ArrowLeft' && el.matches?.('a.ep,.opt')) sideFrom = el;
    const go2 = e => { e.focus({ preventScroll: true }); if (!nav.on.focus(e)) e.scrollIntoView({ block: 'nearest', behavior: nav.glide() }); return true; }, seen = l => [...l].filter(x => x.getClientRects().length);
    // Universos al lado de la portada: es una cuadrícula, no una fila.
    const tiles = el.closest?.('.beside .row');
    if (tiles) {
      const l = [...tiles.children], i = l.indexOf(el), cols = l.filter(x => x.offsetTop === l[0].offsetTop).length, col = i % cols;
      if (key === 'ArrowRight') return col < cols - 1 && l[i + 1] ? go2(l[i + 1]) : true; if (key === 'ArrowLeft') { if (col) return go2(l[i - 1]); const box = view.querySelector('.hero').getBoundingClientRect(), b = seen(view.querySelectorAll('.hero .copy a,.hero .copy button')).filter(x => { const r = x.getBoundingClientRect(); return r.left >= box.left && r.right <= box.right; }).pop(); return b ? go2(b) : true; }
      const to = l[i + (key === 'ArrowDown' ? cols : -cols)]; if (to) return go2(to);
    }
    // Menú en el lateral: arriba y abajo lo recorren, derecha vuelve a donde estabas e izquierda entra en él.
    if (rail()) {
      const bar = document.getElementById('bar'), own = bar.contains(el), items = seen(bar.querySelectorAll('#nav a,#side a,#side button'));
      if (own && key === 'ArrowRight' && !items.some(x => { const a = el.getBoundingClientRect(), b = x.getBoundingClientRect(); return b.left >= a.right && b.top < a.bottom && b.bottom > a.top; })) { const to = barFrom?.isConnected && view.contains(barFrom) ? barFrom : seen(view.querySelectorAll('a[href],button:not([disabled]),input'))[0]; return to ? go2(to) : true; }
      if (own && (key === 'ArrowUp' || key === 'ArrowDown')) { const to = items[items.indexOf(el) + (key === 'ArrowDown' ? 1 : -1)]; return to ? go2(to) : true; }
      if (!own && key === 'ArrowLeft' && view.contains(el) && !el.closest('.panel,.fright,.duo>.stack') && !el.matches('input:not([readonly])')) {
        const a = el.getBoundingClientRect(); if (!seen(view.querySelectorAll('a[href],button,input')).some(x => { const b = x.getBoundingClientRect(); return x !== el && b.right <= a.left + 4 && b.top < a.bottom && b.bottom > a.top; })) { barFrom = el; return go2(bar.querySelector('[aria-current]') || items[0]); }
      }
    }
  }
  if (!tv || !['ArrowUp', 'ArrowDown'].includes(key) || !view.matches('.rows') || document.querySelector('.overlay')) return false;
  const can = e => [...e.querySelectorAll('a[href]:not([tabindex="-1"]),button:not([tabindex="-1"])')].find(x => x.getClientRects().length);
  const all = [...(rail() ? [] : [document.getElementById('bar')]), ...view.children].filter(can), at = all.findIndex(e => e.contains(el));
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
  box.step = step; box.wake = () => { if (!items.length) return; slides[at].sync(); box.paint(); again(); }; box.paint = () => { if (!items[at] || spotFor) return; if (tv) backdrop(items[at].background); else sheet2(items[at].background, store.pref('bg.home', 'normal')); };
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
    again(); film(i);
  }
  // Tráiler sin sonido detrás de la portada, si se pide en Ajustes. Mientras dura, no pasa a la siguiente.
  let filmTimer; function film(i) {
    clearTimeout(filmTimer); box.querySelectorAll('.yt').forEach(f => f.remove()); if (tv || store.kid() || !store.pref('hero.trailer', false)) return;
    filmTimer = setTimeout(async () => { const m = await tmdb.meta(items[i].type, items[i].id).catch(() => null); if (!m?.trailer || at !== i || mine !== turn || drag || document.hidden || document.querySelector('.overlay') || box.getBoundingClientRect().bottom < 200) return;
      const f = trailer(m.trailer, { loop: false, onplay: () => { clearTimeout(heroTimer); heroTimer = setTimeout(() => { if (mine === turn && at === i) items.length > 1 ? step(1) : f.remove(); }, 45000); }, onend: () => { if (mine === turn && at === i) items.length > 1 ? step(1) : f.remove(); } }); slides[i].querySelector('.pic')?.after(f); }, 1800);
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
    items = tidy(l).slice(0, 5);
    if (!items.length) return box.remove(); dots = h('div', { class: 'dots' }, items.map((x, i) => h('button', { tabindex: '-1', 'aria-label': 'Destacado ' + (i + 1), onclick: () => i !== at && show(i, i > at ? 1 : -1) }))); box.replaceChildren(dots); show(0, 0); }, () => box.remove());
  return box;
}
nav.on.edge = (key, el) => { const b = el.closest?.('.hero'); if (!b || !['ArrowLeft', 'ArrowRight'].includes(key)) return false; b.step(key === 'ArrowRight' ? 1 : -1); return true; };

// ---------- pantallas ----------
const cats = (type, list, extra = []) => { const row = catList(type, list, extra); return tv ? row : h('div', { class: 'slider' }, arrows(() => row), row); };
const catList = (type, list, extra) => h('nav', { class: 'cats', 'aria-label': 'Categorías' }, extra, list.map(([id, name, of]) => h('a', { href: `#/genero/${of || type}/${id}/${enc(name)}` }, name)));
// Categorías que salen en Inicio: por defecto, las de películas de siempre.
const catKey = (type, id) => (type === 'series' ? 's' : 'p') + id, allCats = () => ['movie', 'series'].flatMap(type => tmdb.ALL[type].map(([id, name]) => [catKey(type, id), name, type, id]));
const homeCats = () => { if (store.kid()) return tmdb.genres('movie'); const on = store.pref('home.genres', null), set = on === null ? tmdb.GENRES.movie.map(([id]) => catKey('movie', id)) : on.split(','); return allCats().filter(x => set.includes(x[0])).map(([k, name, type, id]) => [id, name + (type === 'series' && set.some(y => y !== k && allCats().find(z => z[0] === y)?.[1] === name) ? ' (series)' : ''), type]); };
// ---------- ¿Qué vemos?: filtros del buscador ----------
const ERAS = [['', 'Cualquiera'], ['new', 'Últimos 2 años'], ['2010', '2010 en adelante'], ['90', '1990 – 2009'], ['old', 'Clásicos']], eraOf = k => { const y = new Date().getFullYear(); return { new: [y - 2, y], 2010: [2010, y], 90: [1990, 2009], old: [1900, 1989] }[k] || null; };
function filterBox(mine, out, idea) {
  const zero = { type: 'movie', id: '', max: 0, era: '', note: 0 }; let f = { ...zero }, on = false, page = 1, ask = 0; const box = h('section', { class: 'filters', 'aria-label': 'Filtros' }), groups = {};
  // Cada filtro es una fila cerrada con lo elegido a la derecha; al pulsarla se abren sus opciones y se cierra la que hubiera.
  const fold = (key, name, list) => {
    const row = h('div', { class: 'seg', hidden: true }), val = h('span', { class: 'val' }), top = h('button', { class: 'lin', 'aria-expanded': 'false', onclick: () => { const to = row.hidden; for (const x of parts) x.shut(); row.hidden = !to; top.setAttribute('aria-expanded', String(to)); } }, h('span', {}, h('strong', {}, name)), val, icon('next')), el = h('div', { class: 'fold', role: 'group', 'aria-label': name }, top, row);
    el.shut = () => { row.hidden = true; top.setAttribute('aria-expanded', 'false'); };
    groups[key] = () => { const l = list(); val.textContent = l.find(x => x[0] === f[key])?.[1] || ''; val.classList.toggle('set', on && f[key] !== zero[key]); row.replaceChildren(...l.map(([v, t]) => h('button', { 'data-v': String(v), 'aria-pressed': String(f[key] === v), onclick: () => { if (key === 'type' && v !== f.type) f.id = ''; f[key] = v; on = true; page = 1; paint(); row.querySelector(`[data-v="${v}"]`)?.focus({ preventScroll: true }); find(); } }, t))); };
    return el;
  };
  const genres = () => store.kid() ? tmdb.genres(f.type) : tmdb.ALL[f.type] || [];
  const parts = []; parts.push(fold('type', 'Qué buscas', () => [['movie', 'Películas'], ['series', 'Series'], ...(store.kid() ? [] : [['saga', 'Sagas']])]), fold('id', 'Género', () => [['', 'Todos'], ...genres()]), fold('max', 'Duración', () => [[0, 'Da igual'], [95, 'Hasta 1 h 35'], [125, 'Hasta 2 h 5']]), fold('note', 'Nota', () => [[0, 'Cualquiera'], [7, 'Más de 7'], [8, 'Más de 8']]), fold('era', 'Época', () => ERAS));
  const clear = h('button', { onclick: () => { f = { ...zero }; on = false; ask++; for (const x of parts) x.shut(); paint(); parts[0].firstChild.focus({ preventScroll: true }); idea(); } }, icon('close'), 'Quitar filtros'), luck = h('button', { class: 'luck', onclick: e => lucky(e.currentTarget) }, icon('dice'), 'Sorpréndeme');
  const open = h('button', { class: 'fopen', 'aria-expanded': 'false', onclick: () => open.setAttribute('aria-expanded', String(box.classList.toggle('open'))) }, icon('sliders'), 'Filtros', icon('next'));
  box.append(h('div', { class: 'fbtns' }, open, luck), h('div', { class: 'fbody' }, h('div', { class: 'lines' }, parts), clear));
  function paint() { for (const k in groups) groups[k](); parts.forEach((x, i) => { if (i) x.hidden = f.type === 'saga'; }); if (f.type === 'series') parts[2].hidden = true; clear.hidden = !on; box.classList.toggle('used', on); }
  const pick = n => tmdb.pickSome(f.type, f.id, f.max, n, { era: eraOf(f.era), note: f.note });
  // Siempre del tipo que se ve elegido, aunque no se haya tocado ningún filtro. No repite lo que ya ha salido ni lo ya visto.
  const given = new Set(); async function lucky(b) { b.disabled = true; try {
    if (f.type === 'saga') { const l = tmdb.mix(tmdb.sagas()); for (const x of l.slice(0, 8)) { const v = await tmdb.sagaCard(x); if (v.id) { go('#/saga/' + v.id); break; } } b.disabled = false; return; }
    let t = null, n = 1 + Math.floor(Math.random() * 15); for (let i = 0; i < 4 && !t; i++) { const raw = await pick(n), seen = store.flags().seen, l = tidy(raw).filter(x => !given.has(x.id) && !seen.has(x.id)); t = l[Math.floor(Math.random() * l.length)]; n = 1 + Math.floor(Math.random() * Math.min(15, raw.pages || 1)); } if (t) given.add(t.id);
    if (t) go(titleHash(t)); else toast('No hay nada con esos filtros.'); } catch (e) { toast(e.message); } b.disabled = false; }
  async function find() {
    if (f.type === 'saga') { ask++; box.start(); return out.replaceChildren(h('div', { class: 'grid' }, tmdb.sagas().map(sagaLink))); }
    const me = ++ask, live = () => me === ask && mine === turn; box.start(); const grid = h('div', { class: twoUp() ? 'grid two' : 'grid' }), more = h('button', { onclick: () => add() }, 'Ver más'); out.replaceChildren(busy('Buscando…'));
    async function add() { if (more.getAttribute('aria-busy')) return; const ready = growing(more); let first = null, gone = false; try { const l = await pick(page++); if (!live()) return; if (page === 2) out.replaceChildren(grid, h('div', {}, more)); const cs = tidy(l).map(t => card(t, twoUp())); grid.append(...cs); gone = l.last || !l.length; first = cs[0] || (gone && grid.lastElementChild); if (!grid.children.length) out.replaceChildren(busy('No hay nada con esos filtros. Quita alguno.')); } catch (e) { if (live()) { page--; page === 1 ? out.replaceChildren(busy(e.message)) : toast(e.message); } } ready(first, gone); }
    await add();
  }
  box.stop = () => { ask++; if (on) { on = false; f = { ...zero }; paint(); } }; box.start = () => {}; paint(); return box;
}
// Al cargar más, la selección pasa a lo primero que llega y la página no se mueve. Un botón desactivado la perdería, y la flecha siguiente empezaría desde arriba.
function growing(more) {
  const had = document.activeElement === more; more.setAttribute('aria-busy', 'true');
  return (first, gone) => { more.removeAttribute('aria-busy'); if (had && first && [more, document.body].includes(document.activeElement)) { first.focus({ preventScroll: true }); if (tv) first.scrollIntoView({ block: 'nearest' }); } if (gone) more.remove(); };
}
const actor = p => h('a', { class: 'actor', href: '#/persona/' + p.id }, h('span', { class: 'face' }, image(p.photo) || p.name[0]), h('strong', {}, p.name), h('small', {}, p.role));
async function personPage(mine, id) {
  view.replaceChildren(busy('Cargando…')); const p = await tmdb.person(id); if (mine !== turn) return;
  const heart = h('button', { onclick: () => { const on = store.togglePerson({ id, name: p.name, photo: p.photo }); paint(); toast(on ? p.name + ', en favoritos.' : p.name + ', fuera de favoritos.'); } }), paint = () => { const on = store.inPeople(id); heart.replaceChildren(icon(on ? 'hearted' : 'heart'), on ? 'Quitar de favoritos' : 'Añadir a favoritos'); }; paint();
  view.replaceChildren(...[h('div', { class: 'who-is' }, p.photo ? h('div', { class: 'big' }, h('span', { class: 'face' }, image(p.photo))) : null, h('div', {}, h('h1', {}, p.name), heart)), p.items.length ? [found('Películas', p.items.filter(t => t.type === 'movie')), found('Series', p.items.filter(t => t.type === 'series'))].filter(s => s.querySelector('.card')) : busy('No hay títulos que mostrar.')].flat()); if (tv) view.querySelector('.card')?.focus({ preventScroll: true });
}
// De dónde sale la portada: tendencias, el Top 10, los favoritos o los catálogos elegidos.
const heroFrom = () => !store.pref('home.hero', true) ? 'off' : store.pref('hero.src', 'auto');
const warmHero = new Map();
function heroLoad(type) {
  if (type && warmHero.has(type)) { const p = warmHero.get(type); warmHero.delete(type); return () => p; }
  const src = type ? 'auto' : heroFrom(), full = l => Promise.all(l.map(t => t.overview && t.background ? t : tmdb.meta(t.type, t.id).then(m => m || t, () => t)));
  if (src === 'top' && !store.kid()) return () => tmdb.top10();
  if (src === 'lista') return async () => { const l = store.myList().slice(0, 6); return l.length ? full(l) : tmdb.trending(type); };
  if (src === 'cat' && !store.kid()) return async () => { const on = store.pref('hero.cats', '').split('|'), rows = ext.rows().filter(r => on.includes(r[2])).slice(0, 2); if (!rows.length) return tmdb.trending(type); const ls = await Promise.all(rows.map(r => r[1](1).catch(() => []))), mix = []; for (let i = 0; i < 6; i++) for (const l of ls) if (l[i]) mix.push(l[i]); return full(mix.slice(0, 8)); };
  return async () => (await tmdb.trending(type, type && !store.kid() ? 1 + Math.floor(Math.random() * 3) : 1)).filter(t => tmdb.wanted(t));
}
const ranked = (t, up, i) => { const c = card(t, up); c.classList.add('ranked'); c.querySelector('.art').append(h('span', { class: 'num', 'aria-hidden': 'true' }, i + 1)); return c; };
function browse(mine, type) {
  const on = !!store.secret('tmdb'), kid = store.kid(), all = [...(on ? tmdb.rows(type, store.lastSeen()) : []), ...(kid ? [] : ext.rows(type))], kind = store.pref('home.kind', false);
  // «PeLis - Películas populares · PeLis · Películas» se queda en «Películas populares · PeLis».
  const brief = (n, k) => { const i = n.lastIndexOf(' · '), from = i > 0 ? n.slice(i + 3) : '', head = i > 0 ? n.slice(0, i) : n, name = from && head.toLowerCase().startsWith(from.toLowerCase()) ? head.slice(from.length).replace(/^[\s\-–:|·]+/, '') || head : head; return name + (kind && k && !/pel[ií]cula|serie|movie|show/i.test(name) ? ' · ' + k : '') + (from && name !== from ? ' · ' + from : ''); };
  const addonRow = ([n, f, , k]) => lazyShelf(brief(n, k), f, mine), heroOn = on && (type || heroFrom() !== 'off');
  const extra = [h('a', { class: 'narrow', href: '#/series' }, 'Series'), h('a', { class: 'narrow', href: '#/peliculas' }, 'Películas')], base = on && !type ? tmdb.rows('', store.lastSeen()) : [];
  const make = {
    cats: () => on && cats('movie', homeCats(), tv ? [] : extra), watching: () => { const l = store.watching(); return l.length && resumeShelf(l); }, fresh: () => on && freshShelf(mine), worlds: () => on && worldShelf(mine),
    lista: () => { const l = [...savedSagas('fav'), ...store.myList().slice(0, 40).map(t => card(t))]; return l.length && shelf('Favoritos', l); }, tarde: () => { const l = [...savedSagas('late'), ...store.laterList().slice(0, 40).map(t => card(t))]; return l.length && shelf('Ver más tarde', l); }, sagas: () => on && sagaShelf(), top10: () => on && lazyShelf('Top 10 de hoy', async () => tidy(await tmdb.trending('', 1, 'day')).slice(0, 10), mine, false, ranked),
    similar: () => base.filter(([n]) => n.startsWith('Porque viste')).map(([n, f]) => lazyShelf(n, f, mine)), popular: () => base.filter(([n]) => !n.startsWith('Porque viste')).map(([n, f]) => lazyShelf(n, f, mine)),
    trec: () => on && trakt.linked() && lazyShelf('Recomendadas para ti', p => trakt.forYou(p), mine), tmes: () => on && trakt.ready() && lazyShelf('Más vistas este mes', p => trakt.month(p), mine),
    addons: () => ext.rows().map(addonRow), ...Object.fromEntries(LISTS.map(id => [id, () => base.filter(r => r[2] === id).map(([n, f]) => lazyShelf(n, f, mine))])),
  };
  const beside = !type && heroOn && innerWidth > 900 && shows('worlds') && store.pref('hero.side', '') === 'universos' ? worldShelf(mine) : null; if (beside) { make.worlds = () => null; whole(beside); }
  const sagaChip = type === 'movie' && on && !kid ? [h('a', { href: '#/sagas' }, 'Sagas')] : [], tools = on && !kid && h('div', { class: 'tools' }, shuffleBtn(), offBtn());
  const body = type ? [on && !tv && cats(type, tmdb.genres(type), sagaChip), tools, ...(on ? kid ? tmdb.rows(type) : rowsFor(type) : []).map(([n, f]) => lazyShelf(n, f, mine)).flatMap((s, i) => i === 1 && sagaChip.length ? [s, sagaShelf()] : [s]), ...(kid ? [] : ext.rows(type).map(addonRow)), on && tv && cats(type, tmdb.genres(type), sagaChip), on && !kid && endless(mine, type)] : homeRows().filter(([id]) => shows(id)).map(([id]) => make[id]());
  const rows = body.flat().filter(Boolean);
  view.classList.add('rows');
  view.replaceChildren(...[
    heroOn && (beside ? h('div', { class: 'beside' }, hero(heroLoad(type), mine, type), beside) : hero(heroLoad(type), mine, type)), ...rows,
    all.length && !rows.length && !heroOn && note('Inicio está vacío', 'Has ocultado todas sus filas. Puedes volver a mostrarlas en Ajustes.', link('#/ajustes/inicio', 'Elegir qué se ve', 'main')),
    !all.length && kid && note('Falta conectar TMDB', 'El perfil infantil lo necesita para saber la edad de cada título. Conéctalo desde un perfil normal, en Ajustes.', h('button', { class: 'main', onclick: () => who(true) }, 'Cambiar de perfil')),
    !all.length && !kid && note('Todo listo para zarpar', 'Conecta TMDB para ver el catálogo, tu cuenta de AllDebrid para ver tus archivos, o añade los addons que quieras.', link(tv ? '#/movil' : hand ? '#/ajustes/conectores' : '#/ajustes', tv ? 'Configurar con el móvil' : hand ? 'Conectar mis cuentas' : 'Abrir Ajustes', 'main')),
  ].filter(Boolean));
  if (tv && !type && !view.querySelector('.hero') && !document.querySelector('#bar').contains(document.activeElement)) document.querySelector('#bar [aria-current]')?.focus({ preventScroll: true });
}
// Una fila entera, en cuadrícula. Si se abre de nuevas, sin haber pasado por su fila, se vuelve a Inicio.
function rowPage(mine, name = '') {
  const load = moreOf.get(name); if (!load) return go('#/'); let n = 0;
  const box = endless(mine, '', async () => { const l = []; let last = false; for (let i = 0; i < 2 && !last; i++) { const x = await load(++n); last = !x.length || !!x.last || !!x.end; l.push(...x); } return Object.assign(l, { end: last }); });
  view.replaceChildren(h('h1', {}, name), store.kid() || !store.secret('tmdb') ? '' : h('div', { class: 'tools' }, offBtn()), box); if (tv) box.first = true;
}
// Al final de Películas y de Series, y en «Ver más»: más títulos, de 40 en 40, sin repetir.
function endless(mine, type, load) {
  const grid = h('div', { class: 'grid' }), more = h('button', { onclick: () => add() }, 'Cargar más'), had = new Set(), next = load || tmdb.wall(type), box = h('section', { class: 'endless' }, load ? null : h('h2', {}, type === 'series' ? 'Más series' : 'Más películas'), grid, h('div', {}, more));
  async function add() {
    if (more.getAttribute('aria-busy')) return; const ready = growing(more); let cs = [], end = false;
    try { const l = await next(); if (mine !== turn) return; end = l.end; cs = tidy(l).filter(t => !had.has(t.type + t.id) && had.add(t.type + t.id)).map(t => card(t)); grid.append(...cs); } catch (e) { toast(e.message); }
    ready(cs[0] || (end && grid.lastElementChild), end); if (end && !grid.children.length) grid.replaceWith(busy('No hay más títulos.')); if (box.first && cs[0]) { box.first = false; cs[0].focus({ preventScroll: true }); }
  }
  box.load = add; near.observe(box); return box;
}
const home = mine => browse(mine);
async function genrePage(mine, type, id, name) {
  const grid = h('div', { class: 'grid' }), more = h('button', { onclick: () => load() }, 'Cargar más');
  let page = 0;
  async function load() {
    if (more.getAttribute('aria-busy')) return; const ready = growing(more); let cs = [], last = false;
    try { do { const l = await tmdb.genre(type, id, ++page); if (mine !== turn) return; cs = visible(l).filter(t => tmdb.wanted(t, Number(id))).map(t => card(t)); last = !!l.last; } while (!cs.length && !last && page < 6); grid.append(...cs); }
    catch (e) { page--; toast(e.message); }
    ready(cs[0] || (last && grid.lastElementChild), last);
  }
  view.replaceChildren(h('h1', {}, name || 'Categoría'), cats(type, tmdb.genres(type)), grid, h('div', {}, more));
  await load();
}

// Buscar sin escribir nada: recomendaciones según lo visto y tus favoritos, y tendencias.
// En el móvil, todo el buscador va igual que los resultados: dos carátulas verticales por fila, hacia abajo.
const twoUp = () => !tv && innerWidth <= 900;
function wall(name, load, mine) {
  if (!twoUp()) return lazyShelf(name, load, mine);
  const s = lazyShelf(name, load, mine, true), first = s.load, more = h('button', { class: 'morebtn', onclick: () => { const had = document.activeElement === more, next = [...s.querySelectorAll('.card')].find(c => !c.offsetWidth); s.classList.add('all'); if (had) next?.focus({ preventScroll: true }); more.remove(); } }, 'Ver más'); s.classList.add('found', 'brief');
  s.load = async () => { await first(); if (s.isConnected && s.querySelectorAll('.card').length > 8) s.append(more); }; return s;
}
function ideas(mine, out) {
  if (!store.secret('tmdb')) return store.kid() || out.append(...ext.rows().slice(0, 4).map(([n, f]) => wall(n, f, mine)));
  const seen = store.lastSeen(), fav = store.myList().find(x => String(x.id).startsWith('tmdb:') && x.id !== seen?.id);
  out.append(...[seen && shows('similar') && wall('Porque viste ' + seen.title, () => tmdb.similar(seen), mine), fav && shows('similar') && wall('Porque te gusta ' + fav.title, () => tmdb.similar(fav), mine),
    wall('Películas del momento', () => tmdb.trending('movie'), mine), wall('Series del momento', () => tmdb.trending('series'), mine)].filter(Boolean));
}

// Resultados: carátulas hacia abajo que ocupan todo el ancho; en el móvil, dos por fila.
function found(name, items) {
  const s = shelf(name, items.map(t => { const c = card(t, true); if (!c.querySelector('.name')) c.append(nameOf(t)); return c; }));
  s.classList.add('found'); return s;
}
function search(mine, q = '') {
  const out = h('div', { class: 'stack' }); let timer, ask = 0, shown = null, whole = false;
  // Mientras se escribe solo se pregunta a TMDB. A los addons, al pulsar Buscar: así no se les satura.
  async function run(text, all) {
    const me = ++ask, live = () => me === ask && mine === turn; clearTimeout(timer); page.classList.toggle('asked', !!text); if (text) filters?.stop();
    const hash = '#/buscar' + (text ? '/' + enc(text) : ''); if (mine === turn && location.hash !== hash) { history.replaceState(history.state, '', hash); if (here) here.hash = hash; }
    if (!text) { shown = ''; filters?.stop(); out.replaceChildren(); return ideas(mine, out); }
    if (text === shown && (whole || !all)) return;
    const on = store.secret('tmdb'), addons = store.kid() ? [] : ext.searchRows(text), ask1 = on ? tmdb.search(text, all) : null;
    // Si se busca a un actor, primero lo suyo; después, los títulos que lleven ese nombre.
    let who = null; const his = ask1?.then(l => { who = l; return l.star ? tmdb.person(l.star) : null; }).catch(() => null);
    const of = (type, name) => async () => { const p = await his; return p ? Object.assign(p.items.filter(t => t.type === type), { title: `${name} de ${p.name}` }) : []; };
    const rows = [...(on ? [['Películas', of('movie', 'Películas')], ['Series', of('series', 'Series')], ['Resultados', async () => { const l = await ask1; await his; return l; }]] : []), ...(all || !on ? addons : [])];
    if (!rows.length) return out.replaceChildren(note('Aún no hay dónde buscar', 'Conecta TMDB o añade un addon con buscador.', link('#/ajustes', 'Abrir Ajustes', 'main')));
    const got = rows.map(() => null), errors = []; let left = rows.length + 1, sets = [];
    const draw = () => {
      if (!live()) return; const any = got.some(l => l?.length) || !!who?.people.length || !!sets.length; if (left && !any) { if (!out.querySelector('.found,.shelf')) out.replaceChildren(busy('Buscando…')); return; } // lo anterior se queda hasta tener algo nuevo
      const held = out.contains(document.activeElement);
      const faces = who?.people.length ? shelf('Actores y directores', who.people.map(actor)) : null, rest = got.map((l, i) => l?.length ? found(l.title || rows[i][0], l) : null);
      const group = sets.length ? shelf('Sagas', sets.map(sagaLink)) : null;
      out.replaceChildren(...[who?.top && faces, group, ...rest.slice(0, on ? 3 : 0), !who?.top && faces, ...rest.slice(on ? 3 : 0)].filter(Boolean), ...errors.map(e => busy(e)), ...(left ? [busy(addons.length && (all || !on) ? 'Buscando en tus addons…' : 'Buscando…')] : any ? [] : [busy(`Sin resultados para «${text}».`)]), ...(!left && !all && on && addons.length ? [busy('Pulsa Buscar para mirar también en tus addons.')] : []));
      if (held) out.querySelector('.card')?.focus({ preventScroll: true });
    };
    shown = text; whole = !!all; draw();
    (on ? tmdb.searchSagas(text) : Promise.resolve([])).then(l => { sets = l; }, () => {}).finally(() => { left--; draw(); });
    await Promise.all(rows.map(([n, f], i) => f().then(l => { got[i] = Object.assign(l.slice(0, 60), { title: l.title }); }, e => { if (live()) { errors.push(`${n}: ${e.message}`); shown = null; } }).finally(() => { left--; draw(); })));
  }
  const input = h('input', { type: 'search', value: q, placeholder: store.kid() ? 'Película o serie' : 'Película, serie, saga o actor', 'aria-label': 'Buscar', enterkeyhint: 'search', autocomplete: 'off', oninput: () => { clearTimeout(timer); const v = input.value.trim(); timer = setTimeout(() => run(v.length > 1 ? v : '', false), 350); } });
  const top = h('div', { class: 'seek' }, h('form', { class: 'line', onsubmit: e => { e.preventDefault(); const v = input.value.trim(); if (v) { run(v, true); if (!tv && matchMedia('(pointer:coarse)').matches) input.blur(); } } }, input, h('button', { class: 'main' }, 'Buscar')));
  const filters = store.secret('tmdb') ? filterBox(mine, out, () => run('')) : null, page = h('div', { class: 'finder' }, h('div', { class: 'fleft' }, top, filters), out); out.classList.add('fright');
  // Al filtrar se deja de buscar por nombre: lo pendiente no debe tapar los resultados.
  if (filters) filters.start = () => { ask++; clearTimeout(timer); shown = null; input.value = ''; };
  view.replaceChildren(page);
  if (!q && !tv && innerWidth > 900) input.focus({ preventScroll: true });
  return run(q, true);
}

// Orden de los apartados de Favoritos y de Ver más tarde.
const FAVS = [['saga', 'Sagas'], ['series', 'Series'], ['movie', 'Películas'], ['person', 'Actores y directores']];
function favOrder() { const l = store.pref('favs.order', '').split(',').map(id => FAVS.find(x => x[0] === id)).filter(Boolean); return [...l, ...FAVS.filter(x => !l.includes(x))]; }
function favSort(from) {
  const was = String(favOrder()); sorter(from, 'Ordenar', tv ? 'Las flechas suben o bajan cada apartado.' : 'Arrastra por los puntos, o usa las flechas. Vale también para Ver más tarde.', favOrder, 'favs.order', '', null, () => store.setPref('favs.order', ''));
  popup.done = () => { if (String(favOrder()) !== was && here?.page === 'lista') { route(); view.querySelector('.lists .chipbtn')?.focus({ preventScroll: true }); } };
}
function list(mine, tab) {
  const late = tab === 'tarde', l = late ? store.laterList() : store.myList(), pick3 = h('div', { class: 'chips lists' }, [['', 'Favoritos', 'hearted', store.myList().length + store.people().length + store.sagas().filter(x => x.fav).length], ['/tarde', 'Ver más tarde', 'later', store.laterList().length + savedSagas('late').length]].map(([to, name, face, n]) => h('a', { class: 'btn', href: '#/lista' + to, 'aria-current': (to === '/tarde') === late ? 'page' : null }, icon(face), name, n ? h('small', {}, n) : null)));
  const split = [['Series', l.filter(t => t.type === 'series')], ['Películas', l.filter(t => t.type === 'movie')], ['Otros', l.filter(t => !['series', 'movie'].includes(t.type))]].filter(([, x]) => x.length);
  const saved = savedSagas(late ? 'late' : 'fav'), sagaBox = saved.length ? h('section', {}, h('h2', {}, 'Sagas'), h('div', { class: 'grid' }, saved)) : null;
  const who = late ? [] : store.people(), stars = who.length ? h('section', {}, h('h2', {}, 'Actores y directores'), h('div', { class: 'cast favcast' }, who.map(p => actor({ ...p, role: '' })))) : null;
  const box = (name, x) => h('section', {}, h('h2', {}, name), h('div', { class: 'grid' }, x.map(t => card(t)))), parts = { saga: sagaBox, person: stars }; for (const [name, x] of split) parts[{ Series: 'series', 'Películas': 'movie' }[name] || 'otros'] = box(name, x);
  const show = [...favOrder().map(x => x[0]), 'otros'].map(k => parts[k]).filter(Boolean); if (show.length > 1) pick3.append(h('button', { class: 'chipbtn', onclick: e => favSort(e.currentTarget) }, icon('grip'), 'Ordenar'));
  view.replaceChildren(h('h1', {}, late ? 'Ver más tarde' : 'Favoritos'), pick3, show.length ? h('div', { class: 'stack favs' }, show) : late ? note('No has apuntado nada', 'Mantén pulsada una carátula, o ábrela, y elige «Ver más tarde». Las películas se quitan solas al terminarlas.') : note('Aún no tienes favoritos', 'Mantén pulsada una carátula, o ábrela, y elige «Añadir a favoritos». También puedes poner el corazón a un actor en su página.'));
}

// Tráiler dentro de Nemo; en la tele, en la app de YouTube, que va mejor con el mando.
const ytUrl = key => 'https://www.youtube.com/watch?v=' + enc(key);
const tube = (key, title, text) => tv ? h('a', { class: 'btn', href: ytUrl(key), target: '_blank', rel: 'noopener noreferrer', onclick: () => closeMenu() }, icon('film'), text) : h('button', { onclick: e => showTrailer(e.currentTarget, key, title) }, icon('film'), text);
function showTrailer(from, key, title) {
  openMenu(from, 'Tráiler de ' + title, '', []); const box = popup.box; box.classList.add('tubebox');
  box.firstChild.replaceChildren(h('div', { class: 'screen' }, trailer(key, { sound: true, loop: false, bare: false })), h('div', { class: 'actions' }, h('button', { class: 'main', onclick: () => closeMenu() }, 'Cerrar'), h('a', { class: 'btn', href: ytUrl(key), target: '_blank', rel: 'noopener noreferrer' }, 'Abrir en YouTube'))); box.querySelector('button').focus();
}
// Nota propia, del 1 al 10.
let voted = null;
function voteMenu(t, from, then = () => voted?.()) {
  const now = store.vote(t.id), born = Date.now(); openMenu(from?.isConnected ? from : document.body, '¿Qué nota le das?', '', []); const box = popup.box; box.classList.add('votes');
  const set = n => { if (Date.now() - born < 250) return; store.setVote(t.id, n); closeMenu(); toast(n ? `Tu nota de ${t.title}: ${n}.` : 'Nota quitada.'); then?.(); };
  box.firstChild.replaceChildren(h('h2', {}, '¿Qué nota le das?'), h('p', {}, t.title), h('div', { class: 'keys' }, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => h('button', { 'aria-pressed': String(n === now), onclick: () => set(n) }, String(n)))), h('div', { class: 'actions' }, now ? h('button', { onclick: () => set(0) }, 'Quitar la nota') : null, h('button', { onclick: () => closeMenu() }, 'Ahora no'))); (box.querySelector('[aria-pressed=true]') || box.querySelector('.keys button:nth-child(8)')).focus();
}
// Apartados de la ficha: se eligen y se ordenan en Ajustes › Ficha.
const PARTS = [['similar', 'Más como esto'], ['reparto', 'Reparto'], ['trailers', 'Tráileres'], ['detalles', 'Detalles'], ['saga', 'Colección'], ['estudios', 'Producción'], ['comentarios', 'Comentarios (Trakt)']];
function ordered(list, key) { const saved = store.pref(key, '').split(',').map(id => list.find(x => x[0] === id)).filter(Boolean); return [...saved, ...list.filter(x => !saved.includes(x))]; }
function parts(m, mine, wide) {
  const flow = kids => h('div', { class: 'row' }, kids), slot = (load, draw) => { const b = h('div', {}, busy('Cargando…')); b.load = () => load().then(l => { if (mine !== turn) return; if (!l.length) { b.closest('.part')?.gone?.(); return b.replaceChildren(busy('No hay nada que mostrar.')); } b.replaceChildren(draw(l)); }, e => { if (mine === turn) b.replaceChildren(busy(e.message)); }); near.observe(b); return b; };
  const make = {
    similar: () => m.similar?.length && (wide ? h('div', { class: 'grid' }, m.similar.slice(0, 18).map(card)) : flow(m.similar.slice(0, 20).map(card))),
    reparto: () => m.people?.length && flow(m.people.map(actor)),
    trailers: () => m.clips?.length && !store.kid() && flow(m.clips.map(c => { const k = [h('span', { class: 'art' }, image(`https://i.ytimg.com/vi/${enc(c.key)}/mqdefault.jpg`), h('b', {}, c.name))]; return tv ? h('a', { class: 'card clip', href: ytUrl(c.key), target: '_blank', rel: 'noopener noreferrer' }, k) : h('button', { class: 'card clip', onclick: e => showTrailer(e.currentTarget, c.key, m.title) }, k); })),
    detalles: () => m.details?.length && h('dl', { class: 'facts2', tabindex: tv ? '0' : null }, m.details.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    saga: () => m.saga && [m.saga.name, slot(m.saga.load, l => h('div', { class: 'stack' }, m.saga.id && !store.kid() ? h('div', {}, h('a', { class: 'btn', href: '#/saga/' + m.saga.id }, 'Ver la saga entera')) : null, wide ? h('div', { class: 'grid' }, l.map(card)) : flow(l.map(card))))],
    estudios: () => m.studios?.length && h('div', { class: 'studios' }, m.studios.map(s => h('span', {}, s.logo ? h('img', { src: s.logo, alt: s.name, loading: 'lazy' }) : s.name))),
    comentarios: () => trakt.ready() && m.imdb && slot(() => trakt.comments(m.type, m.imdb), l => h('div', { class: 'comments' }, l.map(c => { const t = h('p', { hidden: c.spoiler || null }, c.text); return h('article', { tabindex: tv ? '0' : null }, h('strong', {}, c.who), h('small', {}, [c.rating && `★ ${c.rating}`, c.likes && `${c.likes} me gusta`, c.date.split('-').reverse().join('/')].filter(Boolean).join('  ·  ')), c.spoiler ? h('button', { onclick: e => { t.hidden = false; e.currentTarget.remove(); } }, 'Ver, destripa la historia') : null, t); }))),
  };
  return ordered(PARTS, 'page.order').filter(([id]) => store.pref('page.' + id, true)).map(([id, name]) => { const x = make[id](); if (!x) return null; const [n, el] = Array.isArray(x) ? x : [name.replace(/ \(.*/, ''), x]; return { id, name: id === 'saga' ? 'Colección' : n, el: h('section', { class: 'part' }, h('h2', {}, n), el) }; }).filter(Boolean);
}
async function detail(mine, type, id, vid) {
  // Con lo que ya se sabe de la carátula la ficha sale al momento; lo demás se completa al llegar.
  const t0 = !store.kid() && tapped && Date.now() - tapped.at < 2500 && tapped.item.id === id && tapped.item.type === type ? tapped.item : null, bare = () => document.documentElement.classList.remove('ficha');
  if (t0?.poster) {
    if (tv || matchMedia('(min-width:901px)').matches) document.documentElement.classList.add('ficha'); sheet2(t0.background, store.pref('bg.page', 'normal'));
    view.replaceChildren(h('article', { class: 'detail' }, image(t0.background, 'back'), h('div', { class: 'duo' }, h('div', { class: 'side' }, h('div', { class: 'cover' }, image(t0.poster)), h('div', { class: 'title' }, h('h1', {}, t0.title), facts(store.pref('page.rate', true) ? t0 : { ...t0, rating: '' })), h('div', { class: 'about' }, h('p', { class: 'plot' }, t0.overview || ''))), h('div', { class: 'stack' }, busy('Cargando…')))));
  } else view.replaceChildren(busy('Cargando…'));
  let m = null;
  if (store.secret('tmdb') && (/^tt\d/.test(id) || id.startsWith('tmdb:'))) m = await tmdb.meta(type, id).catch(e => { if (!ext.addons().length) throw e; return null; });
  if (!m && !store.kid()) m = await ext.meta(type, id);
  if (mine !== turn) return;
  if (store.kid() && !(m && await tmdb.allowed({ type, id: m.id }))) { if (mine === turn) { bare(); view.replaceChildren(note('No disponible en este perfil', 'Este título no es para la edad del perfil, o no se sabe para qué edad es.', link('#/', 'Volver al inicio', 'main'))); } return; }
  if (mine !== turn) return;
  if (!m) bare(); if (!m) return view.replaceChildren(note('No hay ficha de este título', 'Ni TMDB ni tus addons tienen sus datos.', link('#/', 'Volver al inicio')));
  const saved = plain({ ...m, type, id });
  const body = h('div', { class: 'stack' }), last = m.seasons ? store.lastOf(id) : null, p = m.seasons ? last : store.progress(m.streamId), half = p && !p.done && !vid ? p : null;
  const fav = h('button', { onclick: () => mark(setFav(saved)) }), mark = on => fav.replaceChildren(icon(on ? 'hearted' : 'heart'), on ? 'Quitar de favoritos' : 'Añadir a favoritos'); mark(store.inList(id));
  const later = h('button', { onclick: () => mark2(setLater(saved)) }), mark2 = on => later.replaceChildren(icon(on ? 'close' : 'later'), on ? 'Quitar de Ver más tarde' : 'Ver más tarde'); mark2(store.inLater(id));
  const resume = half ? h('div', { class: 'left' }, h('span', { class: 'track' }, h('i', { style: `width:${half.pos / half.dur * 100}%` })), `Quedan ${Math.max(1, Math.round((half.dur - half.pos) / 60))} min`) : null;
  const about = h('div', { class: 'about' }, h('p', { class: 'plot' }, m.overview), m.cast?.length ? h('p', { class: 'fine' }, 'Reparto: ' + m.cast.join(', ')) : null, m.by?.length ? h('p', { class: 'fine' }, (m.seasons ? 'Creada por ' : 'Dirigida por ') + m.by.join(' y ')) : null);
  // En pantallas anchas la ficha está siempre a la vista y solo se mueve la lista de la derecha. Los títulos similares se abren ahí.
  const wide = tv || matchMedia('(min-width:901px)').matches, extra = vid ? [] : parts(m, mine, wide), tabbed = store.pref('page.tabs', false) && extra.length > 0;
  const infos = h('div', { class: 'opts infos' }, extra.map(x => x.el)), more = extra.length ? h('div', { class: 'stack', hidden: wide || tabbed || null }, infos) : null, main = m.seasons ? 'Episodios' : 'Fuentes';
  const pickTab = to => { const on = to === ''; body.hidden = !on; more.hidden = on; for (const x of extra) x.el.hidden = to !== 'todo' && x.id !== to; [...tabBar.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === to))); (on ? body : more).prepend(tabbed ? tabBar : ''); infos.scrollTop = 0; };
  const tabBar = h('div', { class: 'chips tabbar', role: 'group', 'aria-label': 'Apartados' }, [{ id: '', name: main }, ...extra].map(x => h('button', { 'data-id': x.id, 'aria-pressed': String(!x.id), onclick: e => { pickTab(x.id); e.currentTarget.focus({ preventScroll: true }); } }, x.name)));
  for (const x of extra) x.el.gone = () => { if (!tabbed) x.el.remove(); };
  const swap = more && wide && !tabbed ? h('button', { onclick: () => { const on = more.hidden; pickTab(on ? 'todo' : ''); swap.replaceChildren(icon(on ? 'list' : 'grid'), on ? 'Ver ' + main.toLowerCase() : 'Más información'); if (on) (more.querySelector('a,button,[tabindex="0"]') || swap).focus({ preventScroll: true }); } }, icon('grid'), 'Más información') : null;
  if (tabbed) body.append(tabBar);
  const rate = h('button', { onclick: () => voteMenu(saved, rate, drawVote) }), drawVote = () => { const n = store.vote(id); rate.replaceChildren(icon('check'), n ? 'Tu nota: ' + n : 'Poner nota'); }; drawVote(); voted = drawVote;
  if (wide) document.documentElement.classList.add('ficha');
  const menu = h('div', { class: 'menu' },
    vid ? h('a', { class: 'btn', href: titleHash(saved) }, icon('list'), 'Todos los episodios') : null,
    m.trailer && !store.kid() ? tube(m.trailer, m.title, 'Ver tráiler') : null,
    fav, later, canGet() ? h('button', { onclick: e => getTitle(e.currentTarget, m, vid) }, icon('save'), vid ? 'Descargar este episodio' : m.seasons ? 'Descargar episodios' : 'Descargar') : null, swap, vid ? null : rate,
    half && !m.seasons ? h('button', { onclick: e => { store.dropProgress(m.streamId); sync2.gone(half); e.currentTarget.remove(); resume.remove(); toast('Empezará desde el inicio.'); menu.firstChild.focus(); } }, icon('restart'), 'Empezar desde el inicio') : null);
  sheet2(m.background, store.pref('bg.page', 'normal')); const film = h('div', { class: 'back film' });
  if (!tv && m.trailer && !store.kid() && store.pref('page.trailer', false)) setTimeout(() => { if (mine === turn && film.isConnected && !document.querySelector('.overlay')) film.append(trailer(m.trailer)); }, 1500);
  view.replaceChildren(h('article', { class: 'detail' }, image(m.background, 'back'), film, h('div', { class: 'duo' },
    h('div', { class: 'side' }, h('div', { class: 'cover' }, image(m.poster)), h('div', { class: 'title' }, h('h1', {}, logo(m)), facts(store.pref('page.rate', true) ? m : { ...m, rating: '' })), about, resume, menu), body, more)));
  // «Seguir viendo»: el episodio que toca. Al pulsarlo se reproduce.
  let cont = null, asked = 0;
  async function drawCont() {
    if (!m.seasons || vid) return; const me = ++asked, ep = await upNext(m, id).catch(() => null); if (mine !== turn || me !== asked) return;
    const a = ep && h('a', { class: 'btn cont', href: titleHash(saved, ep.id), onclick: () => { autoVid = ep.id; } }, icon('play'), 'Seguir viendo ' + ep.label), held = document.activeElement, move = held === cont || (tv && !cont && held === menu.firstChild);
    cont?.remove(); cont = a; if (a) menu.prepend(a); if (move && held) (a || menu.firstChild).focus({ preventScroll: true });
  }
  drawCont();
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
  const eps = h('div', { class: 'eps' + (store.pref('page.eps', 'lista') === 'tarjetas' ? ' tiles' : '') + (store.pref('page.blur', false) ? ' blur' : '') }), many = m.seasons.length > 1, name = h('strong', {}), count = h('small', { class: 'tally', role: 'status' }), whole = h('button', { onclick: () => markSeason() });
  const pickBtn = h('button', { class: 'season', 'aria-haspopup': 'dialog', 'aria-label': 'Cambiar de temporada', onclick: () => pickSeason() }, name, icon('next'));
  // En el móvil, el desplegable del propio teléfono; en la tele y el PC, un botón que abre la lista.
  const drop = many ? h('select', { 'aria-label': 'Temporada', onchange: e => season(+e.target.value) }, m.seasons.map(s => h('option', { value: s.n }, s.name))) : null;
  let pick = 0, now = null, list = [];
  const seen = v => store.seenOf(id)(v.id), out = v => !v.released || v.released <= new Date().toLocaleDateString('sv');
  function tally() {
    const n = list.filter(seen).length, can = list.filter(out); count.textContent = !list.length ? '' : n === list.length ? 'Temporada vista' : n ? `${n} de ${list.length} vistos` : `${list.length} episodios`;
    const all = can.length > 0 && can.every(seen); whole.hidden = !can.length; whole.replaceChildren(icon(all ? 'restart' : 'check'), all ? 'Quitar vistos' : 'Marcar temporada'); whole.setAttribute('aria-label', all ? 'Marcar la temporada como no vista' : 'Marcar la temporada como vista');
  }
  function flag(vs, on) { store.setSeen(id, vs.map(v => v.id), on); sync2.seen('series', id, vs.map(v => v.id), on); for (const r of eps.children) r.paint?.(); tally(); drawCont(); }
  function markSeason() { const can = list.filter(out), on = !can.every(seen); flag(can, on); toast(on ? `${now.name}: marcada como vista.` : `${now.name}: marcada como no vista.`); }
  function pickSeason() {
    const items = m.seasons.map(s => { const n = store.seenCount(id, s.n), c = s.count || 0; return h('button', { 'aria-pressed': String(s.n === now?.n), onclick: () => { if (Date.now() - born < 250) return; closeMenu(); season(s.n); } }, h('strong', {}, s.name), h('small', {}, c && n >= c ? '✓ Vista' : n ? `${n} de ${c}` : c ? `${c} episodio${c > 1 ? 's' : ''}` : '')); });
    const born = Date.now(); openMenu(pickBtn, 'Temporadas', '', []);
    popup.box.classList.add('seasonpop'); popup.box.firstChild.replaceChildren(h('h2', {}, 'Temporadas'), h('div', { class: 'seasongrid' }, items)); const at = items.find(b => b.getAttribute('aria-pressed') === 'true') || items[0]; at.focus({ preventScroll: true }); at.scrollIntoView({ block: 'center' });
  }
  const day = d => { const x = new Date(d + 'T12:00'); return isNaN(x) ? '' : x.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const eprate = store.pref('page.eprate', 'ver');
  function episode(v) {
    const small = h('small', {}), tick = h('button', { class: 'tick', onclick: () => flag([v], !seen(v)) }, icon('check')), still = h('span', { class: 'still' }, h('b', {}, v.episode), image(v.thumbnail));
    const a = h('a', { class: 'ep', href: titleHash(saved, v.id), 'aria-description': 'Mantén pulsado para marcar como visto' }, still, h('span', {}, h('strong', {}, `${v.episode}. ${v.title || 'Episodio'}`), small, h('span', { class: 'plot' }, v.overview)));
    const row = h('div', { class: 'epr' }, a, tick); let line = null;
    row.paint = () => { const on = seen(v), p = store.progress(v.id); row.classList.toggle('seen', on); small.textContent = [v.released && (out(v) ? '' : 'Se estrena el ') + day(v.released), v.rating && (eprate === 'ver' || (eprate === 'vistos' && on)) && '★ ' + v.rating, on && 'Visto'].filter(Boolean).join(' · '); tick.setAttribute('aria-pressed', String(on)); tick.setAttribute('aria-label', `Marcar el episodio ${v.episode} como ${on ? 'no visto' : 'visto'}`); tick.title = on ? 'Marcar como no visto' : 'Marcar como visto'; line?.remove(); line = on ? null : bar(p); if (line) still.append(line); };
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
  const shuffle = store.pref('page.shuffle', false) ? h('button', { onclick: async () => { shuffle.disabled = true; try { const ss = m.seasons.filter(s => s.n > 0), vs = (await m.loadSeason((ss[Math.floor(Math.random() * ss.length)] || m.seasons[0]).n)).filter(out), v = vs[Math.floor(Math.random() * vs.length)]; if (v) return go(titleHash(saved, v.id)); } catch (e) { toast(e.message); } shuffle.disabled = false; } }, icon('dice'), 'Al azar') : null;
  body.append(h('div', { class: 'seasonbar' }, many ? pickBtn : h('h2', {}, name), drop ? h('label', { class: 'pick' }, drop, icon('next')) : null, count, shuffle, whole), eps);
  // Se abre por donde vas: la última temporada vista o, si ya está entera, la siguiente.
  const latest = Number(/^T(\d+) E/.exec(store.lastOf(id)?.sub || '')?.[1] ?? NaN), real = m.seasons.filter(s => s.n > 0), full = s => s.count && store.seenCount(id, s.n) >= s.count;
  const at = real.findIndex(s => s.n === latest), i = at >= 0 ? at : real.map(s => store.seenCount(id, s.n) > 0).lastIndexOf(true);
  season((i < 0 ? m.seasons[0] : full(real[i]) && real[i + 1] || real[i]).n);
}

// Lo que toca ver de una serie: lo último si está a medias; si no, el primero sin ver después de ello.
let autoVid = ''; // episodio que se reproduce solo al abrir su página
async function upNext(m, id) {
  const last = store.lastOf(id), seen = store.seenOf(id); if (last && !last.done) return { id: last.key, label: /^T\d+ E\d+/.exec(last.sub || '')?.[0] || '' };
  for (const base of new Set([last?.key, store.farthest(id)])) {
    let at = base;
    for (let i = 0; at && i < 2000; i++) { const ep = await after(m, at); if (!ep) break; if (!seen(ep.id)) return { id: ep.id, label: `T${ep.season} E${ep.episode}` }; at = ep.id; }
  }
  return null;
}
function sources(mine, body, t, vid, sub, extra, show) {
  let auto = autoVid === vid, autoTimer = 0; autoVid = ''; const ref = auto ? store.lastOf(t.id)?.src : null;
  const from = ext.streamAddons(t.type, vid), out = h('div', { class: 'opts' }), filters = h('div', { class: 'chips' }), state = busy('Buscando fuentes…');
  body.append(h('h2', {}, 'Elige calidad'));
  if (!from.length) return body.append(note('Ningún addon cubre este título', 'Añade en Ajustes un addon que ofrezca vídeo, o abre tus archivos de AllDebrid.', link('#/ajustes', 'Añadir addon', 'main'), link('#/alldebrid', 'Mis archivos')));
  body.append(filters, out, state);
  const subs = ext.subtitles(t.type, vid).catch(() => []), all = [], start = document.activeElement;
  // Con «Seguir viendo» arranca la fuente más parecida a la última que se usó. Si se toca algo antes, se deja elegir.
  if (auto) for (const n of ['pointerdown', 'keydown']) body.addEventListener(n, () => { auto = false; }, { once: true });
  function launch() {
    const ok = all.filter(x => webUrl(x.s.url) && x.fit < 2); if (!auto || mine !== turn || (left && !ok.length)) return;
    if (left) { autoTimer = autoTimer || setTimeout(() => { left = 0; launch(); }, 6000); return; }
    auto = false; clearTimeout(autoTimer); if (ok.length) { toast('Abriendo ' + (sub.split(' · ')[0] || 'el episodio') + '…'); (ref ? alike(ref, ok) : ok[0]).el.click(); }
  }
  let only = '', left = from.length; const failed = [], closed = []; // closed: fuentes sin enlace de vídeo
  function draw() {
    const kinds = [...new Set([...all, ...closed].map(x => x.q.res || 'Otras'))], held = document.activeElement;
    if (only && !kinds.includes(only)) only = '';
    filters.replaceChildren(...(kinds.length > 1 ? ['', ...kinds].map(k => h('button', { 'aria-pressed': only === k ? 'true' : 'false', onclick: () => { only = k; draw(); [...filters.children].find(c => c.textContent === (k || 'Todas'))?.focus(); } }, k || 'Todas')) : []));
    const pass = l => l.filter(x => !only || (x.q.res || 'Otras') === only).map(x => x.el);
    out.replaceChildren(...pass(all), ...pass(closed));
    if (held !== document.activeElement && held?.isConnected) held.focus({ preventScroll: true });
    state.textContent = [left ? 'Buscando en más addons…' : all.length || closed.length ? '' : 'No hay ninguna fuente.', ...failed].filter(Boolean).join(' ');
    // En la tele, el foco pasa a la primera fuente si aún no se ha tocado nada.
    if (tv && all.length && start?.closest?.('.menu') && document.activeElement === start) out.querySelector('.opt')?.focus({ preventScroll: true });
  }
  for (const a of from) ext.streams(a, t.type, vid).then(ss => {
    for (const s of ss) {
      const magnet = !native && !store.kid() && !!s.infoHash;
      if ((opens(s) || magnet) && (!store.kid() || webUrl(s.url))) all.push({ q: quality(s), s, fit: fit(s), addon: a.manifest.name });
      else if (!store.kid()) { const q = quality(s); closed.push({ q, el: shut(s, q, a.manifest.name) }); }
    }
    for (const x of all) x.el = x.el || option(x.s, x.q, a.manifest.name, t, vid, sub, subs, extra, show, all);
    if (ss.some(s => !opens(s) && /demasiad|too many|rate.?limit/i.test([s.name, s.title, s.description].join(' ')))) failed.push(`${a.manifest.name} pide esperar unos minutos: ha recibido demasiadas consultas.`);
    closed.sort((x, y) => x.q.rank - y.q.rank || y.q.bytes - x.q.bytes);
    all.sort((x, y) => x.fit - y.fit || x.q.rank - y.q.rank || y.q.bytes - x.q.bytes);
  }).catch(e => failed.push(`${a.manifest.name}: ${e.message}`)).finally(() => { left--; if (!left && !failed.length && t.type === 'movie') remember(t, all.length > 0); if (mine === turn) { draw(); launch(); } });
}
// Lo que necesita el reproductor. show: la ficha de la serie, para saber cuál es el siguiente episodio.
function mediaOf({ s, q, addon, t, vid, sub, subs, extra, show, page, list = [], tried = [] }) {
  tried = [...tried, s.url];
  return { ...extra, tries: tried.length, other: why => { const x = another({ s, q, addon, fit: fit(s) }, list, tried, why); return x && mediaOf({ s: x.s, q: x.q, addon: x.addon, t, vid, sub, subs, extra, show, page, list, tried }); }, url: s.url, title: sub ? `${t.title} · ${sub}` : t.title, heading: t.title, episode: sub, vid, series: t.type === 'series', quality: [q.res, ...q.tags].filter(Boolean).join(' · '), key: vid, info: { ...t, sub: sub || t.year || 'Película', hash: titleHash(t, sub && vid), src: { res: q.res, tags: q.tags, bytes: q.bytes, addon, group: s.behaviorHints?.bingeGroup, fit: fit(s) } },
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
// La fuente más parecida a otra: mismo grupo, calidad, idioma y addon; después, tamaño parecido.
function alike(ref, list) {
  const has = (x, k) => (x.tags || []).includes(k);
  const points = x => (ref.group && x.s.behaviorHints?.bingeGroup === ref.group ? 20 : 0) + (x.q.res === ref.res ? 8 : 0) + ['Castellano', 'Latino', 'VOSE'].reduce((n, k) => n + (has(x.q, k) === has(ref, k) ? 3 : 0), 0)
    + (x.addon === ref.addon ? 3 : 0) + (x.fit > ref.fit ? -10 : 0) + (has(x.q, 'Dolby Vision') === has(ref, 'Dolby Vision') ? 1 : 0);
  return list.map(x => ({ x, n: points(x), far: Math.abs(x.q.bytes - ref.bytes) })).sort((a, b) => b.n - a.n || a.far - b.far)[0]?.x;
}
// Si una fuente falla, la siguiente que se prueba: la más parecida que lleve el vídeo en un enlace. Si el fallo es del formato, antes las de otro formato.
const MAX_TRIES = 15, formatOf = x => { const n = [x.s.name, x.s.title, x.s.description, x.s.behaviorHints?.filename].join(' '); return [/hevc|[hx]\.?265/i.test(n), /\bav1\b/i.test(n), x.q.tags.includes('Dolby Vision')].join(); };
function another(bad, list, tried, why) {
  if (tried.length >= MAX_TRIES) return null;
  const left = list.filter(x => webUrl(x.s.url) && !tried.includes(x.s.url)), diff = why === 'formato' ? left.filter(x => formatOf(x) !== formatOf(bad)) : [];
  return alike({ res: bad.q.res, tags: bad.q.tags, bytes: bad.q.bytes, addon: bad.addon, group: bad.s.behaviorHints?.bingeGroup, fit: bad.fit }, diff.length ? diff : left);
}
async function follow({ s, q, addon, t, vid, extra, show, page }) {
  const ep = await after(show, vid); if (!ep) return null;
  const found = [], wait = (p, ms, other) => Promise.race([p.catch(() => other), new Promise(ok => setTimeout(ok, ms, other))]);
  await wait(Promise.allSettled(ext.streamAddons(t.type, ep.id).map(async a => { for (const x of await ext.streams(a, t.type, ep.id)) if (webUrl(x.url)) found.push({ s: x, q: quality(x), addon: a.manifest.name, fit: fit(x) }); })), 25000);
  const best = alike({ res: q.res, tags: q.tags, bytes: q.bytes, addon, group: s.behaviorHints?.bingeGroup, fit: fit(s) }, found); if (!best) return null;
  const subs = await wait(ext.subtitles(t.type, ep.id), 4000, []);
  return mediaOf({ ...best, t, vid: ep.id, sub: epName(ep), subs, extra: { ...extra, overview: ep.overview || extra.overview }, show, page, list: found });
}
const srcText = (s, q, notes) => [h('span', { class: 'res' }, q.res || 'Vídeo'), h('span', { class: 'what' }, h('strong', { class: store.pref('src.pos', 'arriba') === 'abajo' ? 'under2' : null }, [...q.tags, store.pref('src.size', true) && size(q.bytes)].filter(Boolean).join('  ·  ') || (s.name || 'Ver').split('\n')[0]),
  h('span', { class: 'plot' }, (s.description || s.title || s.name || '').replace(/\s*\n\s*/g, ' · ')), h('small', {}, store.pref('src.logo', false) ? image(ext.addons().find(a => a.manifest.name === notes[0])?.manifest.logo, 'addonlogo') : null, notes.filter(Boolean).join(' · ')))];
// Sale en la lista como las demás, después de las que se reproducen. No trae vídeo: al pulsarla se dice qué es.
function shut(s, q, addon) {
  return h('button', { class: 'opt src', onclick: () => toast(s.infoHash ? 'Esta fuente es un torrent: no trae un vídeo que reproducir.' : 'Esta fuente no trae ningún enlace de vídeo.') }, srcText(s, q, [addon]));
}
function option(s, q, addon, t, vid, sub, subs, extra, show, list) {
  const page = webUrl(s.externalUrl) || (s.ytId && 'https://www.youtube.com/watch?v=' + enc(s.ytId)), direct = webUrl(s.url);
  if (!native && !store.kid() && !direct && !page && s.infoHash) {
    return h('button', { class: 'opt src', onclick: () => playAddonMagnet(s, t, vid, sub, addon) },
      srcText(s, q, [addon, 'preparar con AllDebrid']));
  }
  const kids = srcText(s, q, [addon, !direct && 'se abre fuera de Nemo', direct && ['', 'puede salir sin sonido aquí', 'puede no abrirse aquí'][fit(s)]]);
  if (!direct) return h('a', { class: 'opt src', href: page, target: '_blank', rel: 'noopener noreferrer' }, kids);
  return h('button', { class: 'opt src', onclick: async () => {
    const mine = turn, more = await Promise.race([subs, new Promise(r => setTimeout(r, 2500, []))]);
    if (mine !== turn || document.querySelector('.player')) return;
    start(mediaOf({ s, q, addon, t, vid, sub, subs: more, extra, show, page: show && { mine, vid }, list }));
  } }, kids);
}

// ---------- preparar un torrent de un addon con AllDebrid (solo navegador) ----------
async function playAddonMagnet(stream, title, vid, sub, addon) {
  if (opening || document.querySelector('.player')) return;
  if (!store.secret('alldebrid')) return toast('Conecta AllDebrid en Ajustes antes de abrir torrents.');
  opening = true;
  try {
    toast('Enviando torrent a AllDebrid…');
    const magnet = await ad.uploadMagnet(stream.infoHash);
    toast('AllDebrid está preparando el torrent…');
    await ad.waitMagnet(magnet.id, status => {
      if (Number(status.statusCode) === 1) toast('Descargando torrent en AllDebrid…');
      else if ([2, 3].includes(Number(status.statusCode))) toast('AllDebrid está procesando el archivo…');
    });
    const files = await ad.magnetFiles(magnet.id);
    if (!files.length) throw new Error('El torrent está listo, pero no contiene archivos de vídeo compatibles.');
    const wanted = Number(stream.fileIdx);
    let file = Number.isInteger(wanted) ? files.find(f => f.index === wanted) : null;
    if (!file && files.length === 1) file = files[0];
    if (!file) {
      const choice = prompt('Selecciona el vídeo escribiendo su número:\n' + files.map((f, i) => (i + 1) + '. ' + f.name).join('\n'), '1');
      if (choice === null) return;
      const index = Number(choice) - 1;
      if (!Number.isInteger(index) || !files[index]) throw new Error('Selección de archivo no válida.');
      file = files[index];
    }
    toast('Desbloqueando vídeo…');
    const unlocked = await ad.unlock(file.link);
    const name = file.name.split('/').pop();
    start({ url: unlocked.url, title: sub ? title.title + ' · ' + sub : name, heading: title.title,
      episode: sub, quality: quality({ name }).res, key: 'ad:' + file.link,
      info: { title: name, adLink: file.link, addonVideo: vid, addon },
      streams: unlocked.streams, convert: streamId => ad.converted(unlocked.id, streamId) });
  } catch (e) { toast(e.message || 'No se ha podido preparar el torrent.'); }
  finally { opening = false; }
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
  const saved = canSave() && downOf(f.link); if (saved?.state === 'lista') return playDown(saved);
  if (opening) return; opening = true; toast('Preparando el vídeo…');
  try {
    const u = await ad.unlock(f.link);
    start({ url: u.url, title: f.name, quality: quality({ name: f.name }).res, key: 'ad:' + f.link, info: { title: f.name, adLink: f.link }, streams: u.streams, convert: s => ad.converted(u.id, s) });
  } catch (e) { toast(e.message); } finally { opening = false; }
}
// ---------- descargas ----------
// En el PC y el Mac las hace el programa, que avisa de cómo van; en Android, el gestor de descargas del sistema, al que se le pregunta.
// En el iPhone las guarda VLC y no cuenta cómo van: aquí solo queda lo que se le ha mandado. downs: la última lista.
const dn = async (what, v) => native.load ? JSON.parse(native.down(what, JSON.stringify(v ?? null))) : native.down(what, v);
let downs = [], downSeen = null, downT = 0; const canSave = () => !!native?.down && !store.kid(), viaVlc = () => iOS && !native && !store.kid(), downOf = link => downs.find(x => x.link === link);
const pctOfDown = x => x.size ? Math.min(100, Math.floor(x.done / x.size * 100)) : 0;
function gotDowns(l) {
  if (!Array.isArray(l)) return; const going = downs.filter(x => x.state === 'baja' || (native.load && x.state === 'espera')); downs = l; for (const x of going) if (downOf(x.link)?.state === 'lista') toast('Descargado: ' + x.name);
  downSeen?.(); for (const b of document.querySelectorAll('.optsave')) b.paint?.(); document.querySelector('.downlink')?.classList.toggle('busy', downs.some(x => x.state === 'baja')); askDowns();
}
// Android no avisa: se mira cada poco mientras haya algo bajando y Nemo esté a la vista.
function askDowns() { clearTimeout(downT); if (native?.load && native.down && !document.hidden && downs.some(x => x.state === 'baja' || x.state === 'espera')) downT = setTimeout(() => dn('list').then(gotDowns, () => {}), 1500); }
function downSay(x) {
  const part = `${size(x.done) || '0 MB'} de ${size(x.size) || '…'}`, left = x.speed > 0 && x.size ? (x.size - x.done) / x.speed : 0;
  return { lista: 'Lista para ver sin conexión · ' + size(x.size), espera: (x.note || 'En cola') + (x.done ? ' · ' + part : ''), parada: 'Parada · ' + part, falta: 'El archivo ya no está en ' + (native.load ? 'este aparato' : 'la carpeta'), error: x.error }[x.state] || `${pctOfDown(x)} % · ${part}` + (x.speed ? ` · ${size(x.speed)}/s` : '') + (left ? ` · ${left < 90 ? 'falta un minuto' : left < 5400 ? 'faltan ' + Math.round(left / 60) + ' min' : 'faltan ' + (left / 3600).toFixed(1).replace('.', ',') + ' h'}` : '');
}
async function download(f) {
  try { const u = await ad.unlock(f.link), r = await dn('add', { link: f.link, url: u.url, name: f.name, size: f.size }); if (r?.error) throw new Error(r.error); if (native.load) gotDowns(await dn('list')); } catch (e) { toast(e.message); throw e; }
}
function playDown(x) { const title = x.name.replace(/\.[^.]+$/, ''); start({ url: x.url || 'nemo://app/__down/' + x.id, file: true, local: true, title, quality: quality({ name: x.name }).res, key: 'ad:' + x.link, info: { title: x.name, adLink: x.link } }); }
const dropNow = id => dn('drop', id).then(l => native.load && gotDowns(l));
function dropDown(x, from) { openMenu(from, x.state === 'lista' ? 'Borrar la descarga' : 'Quitar la descarga', x.name + (x.state === 'lista' ? (native.load ? '. Se borra de este aparato.' : '. El archivo va a la papelera.') + ' En AllDebrid sigue estando.' : '. Se borra lo que llevaba descargado.'), [[x.state === 'lista' ? 'Borrar' : 'Quitar', () => dropNow(x.id)], ['Cancelar', null]]); }
// El botón de cada archivo en la página de AllDebrid.
function downBtn(f) {
  const b = h('button', { class: 'optsave', onclick: async () => { const x = downOf(f.link); if (x && x.state !== 'falta' && x.state !== 'error' && x.state !== 'parada') return go('#/descargas'); if (b.getAttribute('aria-busy')) return; b.setAttribute('aria-busy', 'true'); await download(f).then(() => toast('Descargando. Lo ves en Descargas.'), () => {}); b.removeAttribute('aria-busy'); b.paint(); } });
  b.paint = () => { const x = downOf(f.link), t = !x || x.state === 'falta' ? 'Descargar' : x.state === 'lista' ? 'Descargado' : x.state === 'baja' ? pctOfDown(x) + ' %' : x.state === 'espera' ? 'En cola' : x.state === 'error' ? 'Reintentar' : 'Seguir'; if (b.say === t) return; b.say = t; b.setAttribute('aria-label', t + ': ' + f.name); b.replaceChildren(icon(t === 'Descargado' ? 'check' : 'save'), h('span', {}, t)); };
  b.paint(); return b;
}
const toFiles = () => link(store.secret('alldebrid') ? '#/alldebrid' : '#/ajustes/conectores', store.secret('alldebrid') ? 'Ver mis archivos' : 'Conectar AllDebrid', 'main');
// La lista de descargas, igual en su página y en Ajustes.
function downBox() {
  const all = h('div', { class: 'stack downbox' });
  if (!native?.down) { all.append(...(viaVlc() ? vlcBox() : [note('Aquí no se puede descargar', 'Un navegador no puede guardar los vídeos dentro de Nemo. Se descargan en el programa de PC y Mac, en la app de Android y, en el iPhone, a través de VLC.')])); return all; }
  const rows = new Map(), box = h('div', { class: 'opts downs' }), sum = h('p', { class: 'downsum' }), wipe = h('button', { onclick: () => { const l = downs.filter(x => x.state === 'lista'); openMenu(wipe, 'Borrar todas las descargas', `Son ${l.length} y ocupan ${size(l.reduce((n, x) => n + x.size, 0))}. ${native.load ? 'Se borran de este aparato.' : 'Los archivos van a la papelera.'} En AllDebrid siguen estando.`, [['Cancelar', null], ['Borrar todas', async () => { for (const x of l) await dropNow(x.id); toast('Descargas borradas.'); }]]); } }, 'Borrar todas'), top = h('div', { class: 'line downtop2' }, sum, wipe), where = h('div', { class: 'line downwhere' }), empty = note('No hay descargas', store.secret('alldebrid') ? 'Abre tus archivos de AllDebrid y pulsa «Descargar». Después se ven aquí, también sin conexión.' : 'Conecta tu cuenta de AllDebrid para descargar tus archivos y verlos sin conexión.', toFiles());
  const row = x => {
    const text = h('small', {}), line = h('i', {}), acts = h('div', { class: 'actions' }), el = h('div', { class: 'dlrow' }, h('div', { class: 'downtop' }, h('strong', {}, x.name), text), h('span', { class: 'downbar' }, line), acts); let was = '';
    el.paint = x => {
      const say = downSay(x); if (text.textContent !== say) text.textContent = say; line.style.width = (x.state === 'lista' ? 100 : pctOfDown(x)) + '%'; el.dataset.state = x.state; el.now = x; if (was === x.state) return; was = x.state; const had = acts.contains(document.activeElement);
      const b = (name, fn, main) => h('button', { class: main ? 'main' : null, onclick: e => fn(e.currentTarget) }, name), again2 = name => b(name, async me => { me.setAttribute('aria-busy', 'true'); await download(x).catch(() => {}); me.removeAttribute('aria-busy'); }, true), going = x.state === 'baja' || x.state === 'espera';
      acts.replaceChildren(...[x.state === 'lista' ? b('Ver', () => playDown(el.now), true) : going ? (native.load ? null : b('Parar', () => dn('stop', x.id))) : again2({ parada: 'Seguir', error: 'Reintentar', falta: 'Descargar otra vez' }[x.state]), x.state === 'lista' && !native.load ? b('Abrir carpeta', () => dn('show', x.id)) : null, b(x.state === 'lista' ? 'Borrar' : 'Quitar', me => dropDown(el.now, me))].filter(Boolean)); if (had) acts.firstChild.focus({ preventScroll: true });
    };
    return el;
  };
  const draw = () => {
    for (const x of downs) { if (!rows.has(x.id)) rows.set(x.id, row(x)); rows.get(x.id).paint(x); } for (const [id, el] of rows) if (!downs.some(x => x.id === id)) { el.remove(); rows.delete(id); }
    const l = downs.map(x => rows.get(x.id)); if (l.some((el, i) => box.children[i] !== el)) box.replaceChildren(...l); box.hidden = !l.length; empty.hidden = !!l.length;
    const ok = downs.filter(x => x.state === 'lista'), on = downs.filter(x => ['baja', 'espera', 'parada'].includes(x.state)), rest = on.reduce((n, x) => n + Math.max(0, x.size - x.done), 0);
    top.hidden = !l.length; wipe.hidden = ok.length < 2; sum.textContent = [ok.length && `${ok.length} ${ok.length === 1 ? 'descargada' : 'descargadas'} (${size(ok.reduce((n, x) => n + x.size, 0))})`, on.length && `${on.length} a medias` + (rest ? `, ${size(rest)} por bajar` : '')].filter(Boolean).join('  ·  ');
  };
  async function place() {
    const w = await dn('folder');
    if (native.load) return where.replaceChildren(h('p', {}, 'Se guardan en este aparato. ', h('strong', {}, `Quedan ${size(w.free)} libres.`), ' Siguen bajando aunque cierres Nemo.'), hand ? h('button', { role: 'switch', 'aria-checked': String(w.mobile), onclick: async () => { await dn('mobile', !w.mobile); place(); toast(w.mobile ? 'Solo con wifi.' : 'También con datos móviles, desde la próxima descarga.'); } }, w.mobile ? 'Wifi y datos móviles' : 'Solo con wifi') : '');
    const path = h('strong', {}, w); where.replaceChildren(h('p', {}, 'Se guardan en ', path), h('button', { onclick: () => dn('show') }, 'Abrir carpeta'), h('button', { onclick: async () => { path.textContent = await dn('pick'); } }, 'Cambiar carpeta'));
  }
  all.append(where, top, empty, box); draw(); place().catch(() => {}); dn('list').then(gotDowns, () => {}); let seen = false;
  downSeen = () => { seen = seen || all.isConnected; if (all.isConnected || !seen) draw(); else downSeen = null; }; return all;
}
// iPhone: VLC no deja preguntarle cómo va, así que se enseña lo que se le ha mandado.
function vlcBox() {
  const sent = () => store.shared('vlc', []), box = h('div', { class: 'opts downs' }), out = [h('p', { class: 'fine' }, 'En el iPhone las descargas las guarda VLC, y cuánto falta solo se ve allí: en VLC, abre Red y luego Descargas. Aquí tienes lo que le has mandado.'), h('div', { class: 'line' }, h('a', { class: 'btn main', href: 'vlc-x-callback://x-callback-url/' }, icon('out'), 'Abrir VLC'), toFiles()), box];
  const off = x => { store.setShared('vlc', sent().filter(y => y.at !== x.at)); draw(); };
  const gone = (x, from) => openMenu(from, 'Borrar del iPhone', `El vídeo está dentro de VLC y el iPhone solo deja borrarlo desde allí: en VLC, abre Vídeo, mantén pulsado «${x.name}» y elige eliminar. Aquí se quita de la lista.`, [['Abrir VLC', () => { off(x); location.assign('vlc-x-callback://x-callback-url/'); }], ['Solo quitar de la lista', () => off(x)], ['Cancelar', null]]);
  const draw = () => { const l = sent(); box.replaceChildren(...(l.length ? l.map(x => h('div', { class: 'dlrow' }, h('div', { class: 'downtop' }, h('strong', {}, x.name), h('small', {}, [size(x.size), 'mandada a VLC el ' + new Date(x.at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · '))), h('div', { class: 'actions' }, h('button', { onclick: e => gone(x, e.currentTarget) }, 'Borrar')))) : [note('Aún no has descargado nada', 'Abre tus archivos de AllDebrid y pulsa «Descargar».')])); };
  out[1].querySelector('.main:not([href^=vlc])')?.classList.remove('main'); draw(); return out;
}
// Descargas y los archivos de tu cuenta, juntos: en el móvil comparten un solo sitio del menú.
const downTabs = on => h('div', { class: 'chips lists' }, [['descargas', 'Descargas', 'save'], ['alldebrid', 'Mis archivos', 'cloud']].map(([to, name, pic]) => h('a', { class: 'btn', href: '#/' + to, 'aria-current': to === on ? 'page' : null }, icon(pic), name)));
function downPage() { view.replaceChildren(h('h1', {}, 'Descargas'), downTabs('descargas'), downBox()); }
// ---------- descargar desde la ficha ----------
// Solo lo que ya está en tu cuenta de AllDebrid: las fuentes de los addons no se descargan.
let myLib = null; const canGet = () => !store.kid() && !!store.secret('alldebrid') && (canSave() || viaVlc());
function library() { const key = store.secret('alldebrid'); if (!myLib || myLib.key !== key || Date.now() - myLib.at > 120000) { const l = myLib = { key, at: Date.now(), list: ad.library() }; l.list.catch(() => { if (myLib === l) myLib = null; }); } return myLib.list; }
async function getTitle(from, m, vid) {
  if (from.getAttribute('aria-busy')) return; from.setAttribute('aria-busy', 'true'); const mine = turn, [s, e] = vid ? vid.split(':').slice(-2).map(Number) : [];
  try {
    const original = (m.details || []).find(x => x[0] === 'Título original')?.[1], l = filesOf(await library(), { titles: [m.title, original].filter(Boolean), year: parseInt(m.year) || 0, series: !!m.seasons, s, e }); if (mine !== turn || popup) return;
    const what = m.title + (vid ? ` (T${s} E${e})` : '');
    if (!l.length) return openMenu(from, 'No está en tu AllDebrid', `Se pueden descargar los vídeos que tienes en tu cuenta de AllDebrid, y ahí no hay ninguno de «${what}».`, [['Ver mis archivos', () => go('#/alldebrid')], ['Cerrar', null]]);
    if (l.length === 1 && viaVlc()) return saveFile(l[0], from);
    if (l.length === 1) { if (['baja', 'espera', 'lista'].includes(downOf(l[0].link)?.state)) return go('#/descargas'); return await download(l[0]).then(() => toast(`Descargando «${what}». Lo ves en Descargas.`), () => {}); }
    drawer(from, 'Descargar', m.seasons && !vid ? 'Los episodios que tienes en tu AllDebrid.' : 'Tienes varias copias en tu AllDebrid. Elige una.', h('div', { class: 'opts' }, l.map(f => fileRow(f, [f.ep && !vid && `T${f.ep.s} E${f.ep.e}`, quality({ name: f.name }).res, ...quality({ name: f.name }).tags].filter(Boolean).join(' · ')))));
  } catch (x) { toast(x.message); } finally { from.removeAttribute('aria-busy'); }
}
// Un archivo tuyo: al tocarlo se ve, y a su lado se descarga.
function fileRow(f, name) {
  const b = h('button', { class: 'opt', onclick: () => { if (popup) closeMenu(false); playFile(f); } }, h('strong', {}, name || f.name), h('small', {}, [size(f.size), name && f.name.split('/').pop()].filter(Boolean).join(' · ')), bar(store.progress('ad:' + f.link)));
  if (canSave()) return h('div', { class: 'optrow' }, b, downBtn(f)); if (!viaVlc()) return b;
  return h('div', { class: 'optrow' }, b, h('button', { class: 'optsave', 'aria-label': 'Descargar en VLC: ' + f.name, onclick: e => saveFile(f, e.currentTarget) }, icon('save'), h('span', {}, 'Descargar')));
}
if (native?.down) {
  addEventListener('message', e => { if (e.source === window && Array.isArray(e.data?.nemoDown)) gotDowns(e.data.nemoDown); });
  if (native.load) document.addEventListener('visibilitychange', () => { if (!document.hidden && !store.kid()) dn('list').then(gotDowns, () => {}); });
}
// Al abrir: lo que se quedó a medias sigue solo, y sin conexión se va directo a lo descargado.
async function startDown() {
  if (!canSave()) return; gotDowns(await dn('list')); if (here) drawTabs(); if (!navigator.onLine) { if (here?.page === '' && downs.some(x => x.state === 'lista')) go('#/descargas'); return; }
  if (store.secret('alldebrid')) for (const x of downs.filter(x => x.auto)) await download(x).catch(() => {});
}
// Descargar un archivo tuyo en VLC. El enlace se pide antes y se abre al tocar: Safari no deja abrir otra app sin un toque.
async function saveFile(f, from) {
  if (opening) return; opening = true; from.setAttribute('aria-busy', 'true'); toast('Preparando la descarga…');
  try {
    const u = await ad.unlock(f.link); if (!from.isConnected) return;
    openMenu(from, 'Descargar en VLC', `${f.name}${f.size ? ' · ' + size(f.size) : ''}. Se abrirá VLC y lo guardará en este aparato. Después lo ves desde VLC, también sin conexión.`, [['Descargar', () => { store.setShared('vlc', [{ name: f.name, size: f.size, at: Date.now() }, ...store.shared('vlc', [])].slice(0, 50)); saveInVlc(u.url, f.name); }], ['No tengo VLC', () => window.open('https://apps.apple.com/app/id650377962', '_blank', 'noopener')], ['Cancelar', null]]);
  } catch (e) { toast(e.message); } finally { opening = false; from.removeAttribute('aria-busy'); }
}
async function debrid(mine) {
  const tabs2 = store.kid() ? '' : downTabs('alldebrid');
  if (!store.secret('alldebrid')) return view.replaceChildren(h('h1', {}, 'AllDebrid'), tabs2, note('Conecta tu cuenta', 'Verás aquí los enlaces guardados y los archivos que ya tienes listos.', link('#/ajustes', 'Conectar', 'main')));
  view.replaceChildren(h('h1', {}, 'AllDebrid'), tabs2, busy('Leyendo tu cuenta…'));
  myLib = null; const groups = await library(); if (mine !== turn) return;
  if (!groups.length) return view.replaceChildren(h('h1', {}, 'AllDebrid'), tabs2, note('No hay vídeos en tu cuenta', 'Aquí aparecen los enlaces que guardas y los archivos ya listos.'));
  // Cosas que se pueden quitar: cada enlace guardado, y lo demás por grupos enteros, que es como lo borra AllDebrid.
  const things = groups.flatMap(g => g.saved ? g.files.map(f => ({ key: f.link, link: f.link, name: f.name, files: [f] })) : [{ key: 'm' + g.id, id: g.id, name: g.name, files: g.files }]), heavy = l => l.reduce((n, t) => n + t.files.reduce((k, f) => k + (f.size || 0), 0), 0);
  const gone = () => new Set(store.shared('ad.hide', [])), hide = (l, on) => { const now = gone(); for (const t of l) on ? now.add(t.key) : now.delete(t.key); store.setShared('ad.hide', [...now].filter(k => things.some(t => t.key === k))); };
  let mode = '', text = ''; const sel = new Set(), out = h('div', { class: 'stack' }), foot = h('div', { class: 'adfoot' }), tools = h('div', { class: 'line adtools' });
  const fits = t => (t.name + ' ' + t.files.map(f => f.name).join(' ')).toLowerCase().includes(text.toLowerCase()), shown = () => { const g = gone(); return things.filter(t => g.has(t.key) === (mode === 'ocultos') && fits(t)); };
  const set = m => { mode = m; sel.clear(); draw(); (m ? foot : tools).querySelector('button')?.focus({ preventScroll: true }); };
  function erase(l, from) {
    const n = l.length, many = l.length === 1 && l[0].files.length > 1;
    openMenu(from, n === 1 ? 'Borrar de AllDebrid' : `Borrar ${n} de AllDebrid`, `${n === 1 ? `«${l[0].name}»` + (many ? `, con sus ${l[0].files.length} vídeos,` : '') + ' se borra' : 'Se borran'} de tu cuenta${heavy(l) ? ` (${size(heavy(l))})` : ''}. No se puede deshacer. Lo que hayas descargado en este aparato no se toca.`, [['Cancelar', null], ['Borrar de mi cuenta', async () => {
      const bad = await ad.remove({ links: l.filter(t => t.link).map(t => t.link), ids: l.filter(t => t.id).map(t => t.id) }, (i, all) => { if (all > 3) toast(`Borrando ${i} de ${all}…`); }).catch(() => l.length);
      myLib = null; tabbed2.delete('alldebrid'); toast(bad ? `No se han podido borrar ${bad}. Prueba otra vez.` : n === 1 ? 'Borrado de tu AllDebrid.' : `${n} borrados de tu AllDebrid.`); if (mine === turn) debrid(mine);
    }]]);
  }
  const away = l => { hide(l, true); toast(l.length === 1 ? 'Oculto en este aparato.' : `${l.length} ocultos en este aparato.`); set(''); };
  const ask = (t, from) => openMenu(from, t.name, t.files.length > 1 ? `Es un grupo de ${t.files.length} vídeos: se quita entero.` : '', [['Ocultar en Nemo', () => away([t])], ['Borrar de AllDebrid', () => erase([t], from)], ['Cancelar', null]]);
  function drawFoot() {
    const l = shown(), on = things.filter(t => sel.has(t.key)), all = l.length && l.every(t => sel.has(t.key)), b = (name, fn, main) => h('button', { class: main ? 'main' : null, 'aria-disabled': fn ? null : 'true', onclick: e => fn?.(e.currentTarget) }, name);
    const had = [...foot.children].indexOf(document.activeElement); foot.hidden = !mode; foot.replaceChildren(...(mode ? [h('strong', {}, on.length ? `${on.length} ${on.length === 1 ? 'marcado' : 'marcados'} · ${size(heavy(on)) || '0 MB'}` : 'Marca lo que sobra'), b(all ? 'Desmarcar todo' : 'Marcar todo', () => { l.forEach(t => all ? sel.delete(t.key) : sel.add(t.key)); draw(); }),
      mode === 'ocultos' ? b('Volver a mostrar', on.length ? () => { hide(on, false); set(''); } : null) : b('Ocultar en Nemo', on.length ? () => away(on) : null), b('Borrar de AllDebrid', on.length ? me => erase(on, me) : null), b('Salir', () => set(''))] : [])); if (had > 0) foot.children[had]?.focus({ preventScroll: true });
  }
  const pickRow = t => { const b = h('button', { class: 'opt adpick', 'aria-pressed': String(sel.has(t.key)), onclick: () => { sel.has(t.key) ? sel.delete(t.key) : sel.add(t.key); b.setAttribute('aria-pressed', String(sel.has(t.key))); drawFoot(); } }, h('i', {}, icon('check')), h('span', {}, h('strong', {}, t.name), h('small', {}, [t.files.length > 1 && t.files.length + ' vídeos', size(heavy([t]))].filter(Boolean).join(' · ')))); return b; };
  function draw() {
    const l = shown(), off = gone().size;
    tools.hidden = !!mode; tools.replaceChildren(h('button', { onclick: () => set('limpiar') }, icon('check'), 'Limpiar'), off ? h('button', { onclick: () => set('ocultos') }, `Ocultos (${off})`) : '');
    drawFoot(); if (mode) return out.replaceChildren(h('section', { class: 'opts' }, l.length ? l.map(pickRow) : note(mode === 'ocultos' ? 'No hay nada oculto' : 'No hay nada que limpiar', '')));
    const row = (f, t) => { const el = fileRow(f), b = el.matches('.opt') ? el : el.querySelector('.opt'); onHold(b, () => ask(t, b), true); return el; }, saved = l.filter(t => t.link), rest = l.filter(t => t.id), q = text.toLowerCase();
    out.replaceChildren(...[saved.length && h('section', { class: 'opts' }, h('h2', {}, 'Enlaces guardados'), saved.map(t => row(t.files[0], t))), ...rest.map(t => h('section', { class: 'opts' }, h('h2', {}, t.name), t.files.filter(f => (t.name + ' ' + f.name).toLowerCase().includes(q)).map(f => row(f, t)))), !l.length && note(text ? 'No hay nada con ese nombre' : 'No queda nada a la vista', off && !text ? 'Lo que has ocultado está en «Ocultos».' : '')].filter(Boolean));
  }
  view.replaceChildren(h('h1', {}, 'AllDebrid'), tabs2, h('div', { class: 'line' }, h('input', { type: 'search', placeholder: 'Filtrar mis archivos', 'aria-label': 'Filtrar mis archivos', oninput: e => { text = e.target.value.trim(); draw(); } })), iOS && !native && !store.kid() ? h('p', { class: 'fine' }, '¿Vas de viaje? «Descargar» guarda el vídeo en VLC para verlo sin conexión.') : '', tools, foot, out);
  draw();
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

const setupState = () => ({ boton: { url: PHONE_MOVIL, text: TEXTO_BOTON }, trakt: trakt.ready(), tmdb: !!store.secret('tmdb'), alldebrid: !!store.secret('alldebrid'), addons: ext.addons().map(a => a.manifest.name), profiles: store.profiles().map(({ id, name }) => ({ id, name })) });
// Abre la página para el móvil (una por pantalla) y atiende lo que llega. Devuelve su dirección.
let pairing = null;
function pair(mine, changed, ready) {
  if (pairing?.mine === mine) { pairing.changed = changed; return pairing.url; }
  const url = ready || native?.setupStart?.(); if (!url) return null;
  const me = pairing = { mine, url, changed }, done = () => { me.changed(); return setupState(); };
  let pin = null;
  const act = {
    state: setupState,
    tmdb: async v => { await tmdb.api('/configuration', {}, v); await store.setSecret('tmdb', v); toast('TMDB conectado.'); return done(); },
    trakt: async v => { const { id, code } = JSON.parse(v); await trakt.setKeys(String(id || '').trim(), String(code || '').trim()); toast('Claves de Trakt guardadas.'); return done(); },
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
    try { const q = JSON.parse(text); if (mine !== turn || !act.hasOwnProperty(q.action) || (me.line && !['state', 'addon', 'tmdb', 'alldebrid'].includes(q.action))) throw new Error('Vuelve a escanear el código.'); out = await act[q.action](String(q.value || '').trim()); }
    catch (e) { out = { error: e.message }; }
    if (me.line) { me.out.get(id)?.(JSON.stringify(out)); me.out.delete(id); } else native.setupReply(id, JSON.stringify(out));
  };
  return url;
}

// La dirección y el texto del botón están en boton.js. Si es la página de Nemo, en el PC lleva detrás el código de cada vez; si es otra, se abre tal cual.
const OURS = PHONE_MOVIL.endsWith('#/enlazar/aqui'), PHONE = PHONE_MOVIL.replace(/aqui$/, '');
// Página del móvil: lo que se escribe aquí se guarda en el otro aparato.
async function linkPage(mine, id = '', code = '') {
  const here2 = id === 'aqui'; if (here2 && store.kid()) return go('#/'); // desde el propio móvil: la misma página, guardando aquí
  if (!here2 && !/^nemo-[a-z2-9]{20}$/.test(id) || !here2 && !/^[\w-]{43}$/.test(code)) return view.replaceChildren(note('Ese enlace no vale', `Vuelve a pulsar «${TEXTO_BOTON}» en el otro aparato.`, link('#/', 'Ir al inicio', 'main')));
  let line = null; view.replaceChildren(busy('Conectando con el otro aparato…'));
  if (here2) {
    pair(mine, () => {}, 'aqui'); const me = Object.assign(pairing, { line: { stop() {} }, n: 0, out: new Map() });
    line = { alive: () => true, stop() {}, ask: (action, value) => new Promise((ok, ko) => { const k = ++me.n; me.out.set(k, t => { const o = JSON.parse(t); o.error ? ko(new Error(o.error)) : ok(o); }); globalThis.__remote(k, JSON.stringify({ action, value })); }) };
  }
  const connect = async () => { if (line?.alive()) return line; const l = await enlace.join(id, code); if (mine !== turn) { l.stop(); throw new Error('Cancelado.'); } return line = l; };
  const ask = async (a, v) => (await connect()).ask(a, v); let s; try { s = await ask('state'); } catch (e) { if (mine === turn) view.replaceChildren(note('No se ha podido conectar', e.message, h('button', { class: 'main', onclick: route }, 'Reintentar'), link('#/', 'Ir al inicio'))); return; } if (mine !== turn) return;
  const list = h('p', {}), tm = h('p', {}), adText = h('p', {}), adGo = h('button', { class: 'main' }, 'Conectar AllDebrid');
  const show = () => { list.textContent = s.addons.length ? 'Tiene: ' + s.addons.join(', ') + '.' : 'Aún no tiene ninguno.'; tm.textContent = s.tmdb ? 'Conectado. Puedes cambiar la clave.' : 'Da carátulas, sinopsis y temporadas.'; adText.textContent = s.alldebrid ? 'Conectado.' : 'Se confirma en la web de AllDebrid, sin escribir tu contraseña aquí.'; adGo.hidden = s.alldebrid; }; show();
  const form = (label, attrs, text, action, said) => { const input = h('input', { 'aria-label': label, placeholder: label, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...attrs }), b = h('button', { class: 'main' }, text);
    return h('form', { class: 'line', onsubmit: async e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; b.disabled = true; try { s = await ask(action, v); input.value = ''; show(); toast(said(s)); } catch (x) { toast(x.message); } b.disabled = false; } }, input, b); };
  adGo.onclick = async () => { adGo.disabled = true; try { const p = await ask('alldebrid'); adText.replaceChildren('Confirma este código en la web de AllDebrid: ', h('strong', { class: 'code' }, p.pin)); adGo.replaceWith(h('a', { class: 'btn main', href: webUrl(p.url) || 'https://alldebrid.com/pin/', target: '_blank', rel: 'noopener noreferrer' }, 'Abrir AllDebrid y confirmar')); } catch (x) { toast(x.message); adGo.disabled = false; } };
  view.replaceChildren(h('div', { class: 'stack linkpage' }, h('h1', {}, here2 ? 'Configurar Nemo' : 'Configurar el otro Nemo'), h('p', {}, here2 ? 'Todo en una sola página. Se guarda en este aparato.' : 'Lo que pongas aquí se guarda allí al momento.'),
    h('section', {}, h('div', { class: 'lhead' }, h('div', {}, h('h2', {}, 'Addons'), list), h('a', { class: 'btn', href: ENLACE_AYUDA, target: '_blank', rel: 'noopener noreferrer' }, TEXTO_AYUDA)), form('https://…/manifest.json', { type: 'text', inputmode: 'url' }, 'Añadir', 'addon', x => x.added + ' añadido.')),
    h('section', {}, h('h2', {}, 'TMDB'), tm, h('a', { class: 'btn', href: TMDB_KEY, target: '_blank', rel: 'noopener noreferrer' }, 'Conseguir mi clave de TMDB'), form('Clave de TMDB', { type: 'password' }, 'Guardar', 'tmdb', () => 'TMDB conectado.')),
    h('section', {}, h('h2', {}, 'AllDebrid'), adText, adGo)));
  document.addEventListener('visibilitychange', async function back() { if (mine !== turn) { line?.stop(); return document.removeEventListener('visibilitychange', back); } if (!document.hidden) try { s = await ask('state'); show(); } catch { /* se reintenta al enviar */ } });
}
// La tele recibe un vídeo de otro Nemo de la red. Se reproduce con su propio motor, y contesta con su estado al que lo ha enviado.
if (tv && native.castReply) globalThis.__castIn = (id, text) => {
  let out = {}; const box = () => document.querySelector('.player,.mini-player');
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
globalThis.__lean = () => { tmdb.forget(); trakt.forget(); kept.clear(); }; // Android avisa de que falta memoria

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

let was = 0; addEventListener('scroll', () => { const y = scrollY; document.documentElement.classList.toggle('scrolled', y > 24); if (Math.abs(y - was) < 8) return; document.documentElement.classList.toggle('down', y > was && y > 120); was = y; }, { passive: true }); // el menú adaptable se encoge al bajar
// ---------- vista previa al dejar el ratón sobre una carátula ----------
if (!tv) {
  let peek = null, timer; const shut2 = () => { clearTimeout(timer); peek?.remove(); peek = null; };
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse' || !store.pref('hover.on', false)) return; const c = e.target.closest?.('.card'); if (peek?.contains(e.target)) return;
    if (!c?.item?.id || c.item.adLink) { if (!peek?.contains(e.target)) shut2(); return; } if (peek?.from === c) return; shut2();
    timer = setTimeout(() => show2(c), store.pref('hover.wait', 1) * 1000);
  });
  document.addEventListener('scroll', () => { if (peek) shut2(); }, true); addEventListener('hashchange', shut2); document.addEventListener('pointerdown', e => { if (!peek?.contains(e.target)) shut2(); }, true);
  async function show2(c) {
    if (!c.isConnected || !c.matches(':hover') || document.querySelector('.overlay')) return; const t = c.item, r = c.getBoundingClientRect(), z = innerWidth / document.documentElement.clientWidth || 1, w = Math.max(340, Math.min(440, r.width * 1.5)), box = h('div', { class: 'peek', style: `width:${w}px` });
    const media = h('a', { class: 'pscreen', href: titleHash(t) }, image(t.background || t.thumb || t.poster)), line = h('div', {}, h('p', { class: 'facts' }, t.year || '')), text = h('p', { class: 'plot' }, t.overview || ''), fav = h('button', { class: 'round', 'aria-label': 'Favorita', onclick: () => { setFav(t); drawFav(); remark(); } }), drawFav = () => fav.replaceChildren(icon(store.inList(t.id) ? 'hearted' : 'heart')); drawFav();
    box.append(media, h('div', { class: 'pbody' }, h('div', { class: 'actions' }, h('a', { class: 'btn main', href: titleHash(t) }, icon('play'), 'Ver'), fav), h('strong', {}, t.title), line, text)); box.from = c; peek = box; document.body.append(box);
    const place = () => { const b = box.getBoundingClientRect(); box.style.left = Math.max(10, Math.min(r.left + r.width / 2 - b.width / 2, innerWidth - b.width - 10)) / z + 'px'; box.style.top = Math.max(10, Math.min(r.top + r.height / 2 - b.height / 2, innerHeight - b.height - 10)) / z + 'px'; }; place(); box.classList.add('on');
    if (!store.secret('tmdb')) return; const m = await tmdb.meta(t.type, t.id).catch(() => null); if (!m || peek !== box) return; line.replaceChildren(facts(m)); text.textContent = m.overview || ''; place();
    if (m.trailer && !store.kid() && store.pref('hover.trailer', false)) media.append(trailer(m.trailer, { sound: store.pref('hover.sound', false), from: store.pref('hover.from', 0) }));
  }
}
addEventListener('nemo:seen', e => { const t = e.detail; if (t?.id && store.pref('play.vote', false) && !store.vote(t.id)) setTimeout(() => { if (!document.querySelector('.overlay')) voteMenu(t, document.activeElement); }, 400); });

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

// ---------- piezas de Ajustes: filas y panel lateral ----------
function drawer(from, title, text, kids, foot) {
  openMenu(from, title, '', []); const box = popup.box; box.classList.remove('pop'); box.classList.add('drawer');
  box.firstChild.replaceChildren(h('h2', {}, title), text ? h('p', {}, text) : '', h('div', { class: 'dbody' }, kids), ...(foot ? [h('div', { class: 'dfoot' }, foot)] : []), h('button', { class: 'dclose round', 'aria-label': 'Cerrar', onclick: () => closeMenu() }, icon('close')));
  (box.querySelector('.dbody [aria-pressed=true]') || box.querySelector('.dbody button,.dbody a,.dbody input,.dfoot button') || box.querySelector('button')).focus({ preventScroll: true });
  box.addEventListener('focusin', e => { if (tv || !e.target.matches(':hover')) e.target.scrollIntoView({ block: 'nearest' }); }); return box;
}
const fresh2 = () => { look(); kept.clear(); drawTabs(); };
const say = (name, hint) => h('span', {}, h('strong', {}, name), hint ? h('small', {}, hint) : null);
// Interruptor. shared: ajuste del aparato y no del perfil.
function sw(key, name, hint, def, { shared, after, off } = {}) {
  const get = () => shared ? store.shared(key, def) : store.pref(key, def), b = h('button', { class: 'switch lin', role: 'switch', 'data-hint': hint || null, onclick: () => { if (off?.()) return; const v = !get(); shared ? store.setShared(key, v) : store.setPref(key, v); fresh2(); after?.(v); b.paint(); b.parentElement?.querySelectorAll('.lin').forEach(x => x !== b && x.paint?.()); } }, say(name, hint), h('i', {}));
  b.paint = () => { b.setAttribute('aria-checked', String(!!get())); off?.() ? b.setAttribute('aria-disabled', 'true') : b.removeAttribute('aria-disabled'); }; b.paint(); return b;
}
// Fila que abre un panel. value(): lo que se ve a la derecha.
function lin(name, hint, value, open) { const v = h('span', { class: 'val' }), b = h('button', { class: 'lin', 'data-hint': hint || null, onclick: () => open(b) }, say(name, hint), v, open.none ? null : icon('next')); b.paint = () => { v.textContent = value?.() || ''; }; b.paint(); return b; }
// Una opción entre varias: [valor, nombre, explicación, dibujo].
function choose(key, name, hint, list, def, { shared, after, text } = {}) {
  const get = () => shared ? store.shared(key, def) : store.pref(key, def);
  const b = lin(name, hint, () => list.find(x => x[0] === get())?.[1], from => {
    const draw = () => list.map(([v, t, note, pic]) => h('button', { class: 'lin pickone', 'aria-pressed': String(v === get()), 'data-v': String(v), onclick: async e => { shared ? store.setShared(key, v) : store.setPref(key, v); fresh2(); b.paint(); const me = e.currentTarget; [...me.parentElement.children].forEach(x => x.setAttribute('aria-pressed', String(x === me))); if (after) await after(v, me); } }, pic || null, say(t, note), icon('check')));
    drawer(from, name, text || hint, draw());
  });
  return b;
}
// Lista que se enciende, se apaga y se ordena. Sin isOn, solo se ordena.
// Lo encendido va arriba y en su orden; lo apagado, debajo. Con ratón o dedo se arrastra; con el mando, las flechas.
function sorter(from, title, text, rows, orderKey, prefix, isOn, reset) {
  const box = h('div', { class: 'sorter' + (isOn ? '' : ' fixed') }), all = !isOn; isOn = isOn || (() => true);
  const draw = (held, act) => {
    const l = rows(), on = l.filter(x => isOn(x[0])), off = l.filter(x => !isOn(x[0])), save = (a, b = off.map(x => x[0])) => { store.setPref(orderKey, [...a, ...b].join(',')); fresh2(); }, ids = on.map(x => x[0]);
    const row = ([id, name, note], i, live) => {
      const swap = d => { const a = [...ids]; [a[i], a[i + d]] = [a[i + d], a[i]]; save(a); draw(id, d < 0 ? 'up' : 'down'); }, arrow = (d, act, word, ok) => h('button', { class: 'round arrow', 'data-act': act, 'aria-label': word + ' ' + name, 'aria-disabled': ok ? null : 'true', onclick: () => ok && swap(d) }, icon(act));
      const el = h('div', { class: 'sortrow' + (live ? '' : ' off'), 'data-id': id }, live ? h('button', { class: 'grip', 'data-act': 'grip', title: 'Arrastra para mover', 'aria-label': 'Mover ' + name, onpointerdown: grab }, icon('grip')) : h('span', {}), h('span', {}, h('strong', {}, name), note ? h('small', {}, note) : null), live ? arrow(-1, 'up', 'Subir', i > 0) : null, live ? arrow(1, 'down', 'Bajar', i < on.length - 1) : null,
        all ? null : h('button', { class: 'switch', role: 'switch', 'data-act': 'on', 'aria-label': name, 'aria-checked': String(live), onclick: () => { store.setPref(prefix + id, !live); live ? save(ids.filter(x => x !== id), [id, ...off.map(x => x[0])]) : save([...ids, id], off.map(x => x[0]).filter(x => x !== id)); draw(id, 'on'); } }, h('i', {})));
      function grab(e) {
        if (e.button) return; e.preventDefault(); const grip = e.currentTarget, list = el.parentElement, body = box.closest('.dbody'); grip.setPointerCapture(e.pointerId); el.classList.add('held');
        const go2 = m => { const y = m.clientY, b = body.getBoundingClientRect(); if (y > b.bottom - 50) body.scrollTop += 12; else if (y < b.top + 50) body.scrollTop -= 12; const mid = x => { const r = x.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
          for (let n; (n = el.nextElementSibling) && y > mid(n);) el.before(n); for (let p; (p = el.previousElementSibling) && y < mid(p);) el.after(p); }; // se mueve la vecina: mover la arrastrada soltaría el puntero
        const end = () => { for (const [n, f] of [['pointermove', go2], ['lostpointercapture', end]]) grip.removeEventListener(n, f); el.classList.remove('held'); save([...list.children].map(x => x.dataset.id)); draw(id, 'grip'); };
        grip.addEventListener('pointermove', go2); grip.addEventListener('lostpointercapture', end);
      }
      return el;
    };
    const body = box.closest('.dbody'), y = body?.scrollTop; box.replaceChildren(all ? '' : h('h3', {}, `Se ven · ${on.length}`), on.length ? h('div', { class: 'sortlist' }, on.map((x, i) => row(x, i, true))) : h('p', {}, 'Ninguna. Enciende alguna de abajo.'), off.length ? h('h3', {}, `Ocultas · ${off.length}`) : '', off.length ? h('div', { class: 'sortlist' }, off.map((x, i) => row(x, i, false))) : ''); if (body) body.scrollTop = y;
    if (held) { const r = box.querySelector(`[data-id="${held}"]`); (r?.querySelector(`[data-act=${act}]`) || r?.querySelector('button'))?.focus({ preventScroll: true }); if (act === 'on' && tv) r?.scrollIntoView({ block: 'nearest' }); }
  };
  draw(); drawer(from, title, text, box, h('button', { onclick: () => { reset(); fresh2(); draw(); } }, 'Como al principio'));
  if (tv) box.querySelector('.arrow,.switch')?.focus({ preventScroll: true }); else box.querySelector(all ? '.grip' : '.switch')?.focus({ preventScroll: true });
}
const look3 = k => h('span', { class: 'mock home ' + k }, h('span', {}, h('i', {}), k === 'u' ? h('em', {}, Array.from({ length: 6 }, () => h('b', {}))) : null), h('span', {}, Array.from({ length: 6 }, () => h('b', {}))));
// Miniatura de cada tema.
const mock = id => h('span', { class: 'mock ' + id }, h('i', {}), h('span', {}, Array.from({ length: id === 'clasico' ? 4 : 6 }, () => h('b', {}))));
// Icono de la aplicación: en el PC cambia el de la ventana; en el iPhone, el que se pone al añadir Nemo a la pantalla de inicio.
const ICONSET = [['', 'Original'], ['azul', 'Azul ártico'], ['esmeralda', 'Esmeralda'], ['rosa', 'Oro rosa'], ['cobre', 'Cobre'], ['grafito', 'Grafito']], iconFile = id => id ? `icons/i-${id}.png` : 'icons/180.png';
function appIcon() { const id = store.shared('icon', ''); if (!ICONSET.some(x => x[0] === id)) return; document.querySelector('link[rel=icon]').href = iconFile(id); document.querySelector('link[rel=apple-touch-icon]').href = iconFile(id); native?.desk?.set('icon', id); }

const TMDB_KEY = 'https://www.themoviedb.org/settings/api';
function settings(mine, part) {
  const again = () => { if (mine !== turn) return; const k = popup?.from?.dataset.acc; closeMenu(false); settings(mine, part); if (k) document.querySelector(`[data-acc=${k}]`)?.focus({ preventScroll: true }); };
  let asking = '', accs = []; // asking: la cuenta que está esperando un código
  const hold = box => { const d = box.closest('.drawer'); if (d && !d.contains(document.activeElement)) (box.querySelector('button,a,input') || d.querySelector('.dclose')).focus({ preventScroll: true }); };
  const adBox = h('div', { class: 'box' });
  const adForm = () => {
    if (store.secret('alldebrid')) {
      const who = h('p', {}, 'Comprobando la cuenta…');
      adBox.replaceChildren(who, h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#/alldebrid' }, 'Ver mis archivos'), canSave() ? h('a', { class: 'btn', href: '#/descargas' }, 'Descargas') : null, h('button', { onclick: async () => { await store.setSecret('alldebrid', ''); again(); } }, 'Desconectar')));
      ad.user().then(u => { who.textContent = `Conectado como ${u.username}. ${u.isPremium ? 'Premium hasta el ' + new Date(u.premiumUntil * 1000).toLocaleDateString('es-ES') + '.' : 'La cuenta no es premium.'}`; }, e => { who.textContent = e.message; });
    } else adBox.replaceChildren(h('p', {}, 'Recibirás un código para confirmar en la web de AllDebrid. Aquí no se escribe ninguna contraseña.'), h('button', { class: 'main', onclick: pin }, 'Conectar AllDebrid'));
  };
  async function pin() {
    asking = 'ad'; adBox.replaceChildren(busy('Pidiendo un código…')); hold(adBox);
    try {
      const p = pending.get() || await ad.pinStart(), site = webUrl(p.base_url) || 'https://alldebrid.com/pin/', full = webUrl(p.user_url) || site; pending.set({ pin: p.pin, check: p.check, base_url: p.base_url, user_url: p.user_url, until: Date.now() + p.expires_in * 1000 });
      // En un móvil la propia web de AllDebrid se abre con el código ya puesto: basta con confirmar y volver.
      if (hand || (!tv && matchMedia('(pointer:coarse)').matches)) adBox.replaceChildren(h('p', {}, 'Pulsa el botón, confirma en la web de AllDebrid y vuelve aquí. Se conecta solo.'), h('a', { class: 'btn main', href: full, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir AllDebrid y confirmar'), h('p', { class: 'fine' }, 'Si te pide un código: ', h('strong', { class: 'code' }, p.pin)), busy('Esperando tu confirmación…'));
      else adBox.replaceChildren(tv ? h('p', {}, 'Escanea el código con el móvil, o entra en ' + site.replace(/^https?:\/\//, '') + ' y escribe:') : h('p', {}, 'Entra en ', h('a', { href: full, target: '_blank', rel: 'noopener noreferrer' }, site.replace(/^https?:\/\//, '')), ' con el móvil o el PC y escribe:'),
        h('div', { class: 'pair' }, tv ? qr(full) : null, h('p', { class: 'pin' }, p.pin)), busy('Esperando tu confirmación…'));
      if (await waitPin(p, mine)) { toast('AllDebrid conectado.'); return again(); }
      if (mine === turn) { pending.set(null); toast('El código ha caducado. Pide otro.'); asking = ''; adForm(); hold(adBox); }
    } catch (e) { pending.set(null); if (mine === turn) { toast(e.message); asking = ''; adForm(); hold(adBox); } }
  }
  const form = (label, hint, attrs, text, save) => {
    const input = h('input', { 'aria-label': label, placeholder: hint, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...attrs });
    return h('form', { class: 'line', onsubmit: async e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; try { toast(await save(v)); again(); } catch (x) { toast(x.message); } } }, input, h('button', { class: 'main' }, text));
  };
  const saveTmdb = async v => { await tmdb.api('/configuration', {}, v); await store.setSecret('tmdb', v); return 'TMDB conectado.'; };
  // Pegar con un toque: lee lo copiado solo al pulsar el botón, y lo guarda si TMDB lo acepta.
  const pasteTmdb = async () => { try { const v = (native?.clip ? native.clip() : await navigator.clipboard.readText()).trim(); if (!v) throw new Error('No hay nada copiado.'); if (!/^[\w.-]{20,}$/.test(v)) throw new Error('Lo copiado no parece una clave de TMDB.'); toast(await saveTmdb(v)); again(); } catch (e) { toast(e.name === 'NotAllowedError' ? 'El navegador no deja pegar. Mantén pulsado el cuadro y elige Pegar.' : e.message); } };
  const tm = () => store.secret('tmdb')
    ? [h('p', {}, 'Conectado.'), h('button', { onclick: async () => { await store.setSecret('tmdb', ''); again(); } }, 'Quitar clave')]
    : [h('p', {}, 'La clave es gratuita: entra con tu cuenta de TMDB, cópiala y pégala aquí.'),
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
  const sync = () => { drawAddons(); accs.forEach(b => b.paint()); if (adBox.isConnected && (asking !== 'ad' || store.secret('alldebrid'))) { asking = ''; adForm(); hold(adBox); } drawState(); if (people.idle) listPeople(); };
  const remote = native?.setupStart && !kid && !hand ? pair(mine, sync) : null;
  // El botón de boton.js. En la tele abre su apartado «Desde el móvil», y la página que sale ahí lleva el mismo botón.
  const byPhone = () => kid ? null : tv ? (remote ? h('a', { class: 'btn byphone', href: '#/ajustes/movil' }, icon('phone'), TEXTO_BOTON) : null) : !OURS ? h('a', { class: 'btn byphone', href: PHONE_MOVIL, target: '_blank', rel: 'noopener noreferrer' }, icon('phone'), TEXTO_BOTON) : hand || twoUp() ? h('a', { class: 'btn byphone', href: '#/enlazar/aqui' }, icon('phone'), TEXTO_BOTON) : enlace.possible() ? h('button', { class: 'byphone', onclick: async e => {
    const b = e.currentTarget, tab = native ? null : window.open('about:blank', '_blank'); b.disabled = true; // la pestaña se abre ya: después el navegador la bloquearía
    try {
      if (pairing?.mine !== mine) { const line = await enlace.wait((text, answer) => { const me = pairing; if (me?.line === line) { const id = ++me.n; me.out.set(id, answer); globalThis.__remote(id, text); } }, !native); if (mine !== turn) { line.stop(); throw new Error('Has salido de Ajustes.'); }
        pair(mine, sync, PHONE + line.path); Object.assign(pairing, { line, n: 0, out: new Map() }); }
      if (tab) { tab.opener = null; tab.location.replace(!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? pairing.url : pairing.url.replace(/^[^#]*/, location.href.replace(/#.*/, ''))); } else window.open(pairing.url, '_blank');
      toast('Enlace abierto. Deja Ajustes abierto hasta terminar.');
    } catch (x) { tab?.close(); toast(x.message); } b.disabled = false;
  } }, icon('phone'), TEXTO_BOTON) : null;
  // ---------- Trakt ----------
  const trBox = h('div', { class: 'box' });
  function trDraw() {
    if (trakt.linked()) {
      const on = sync2.on(), at = sync2.last(), other = !on && trakt.owner() != null && store.profiles().find(p => p.id === trakt.owner());
      const flip = async () => { sync2.reset(); await trakt.setOwner(on ? null : store.profile().id); trDraw(); hold(trBox); if (!on) go2(); };
      const go2 = async () => { try { if (!store.secret('tmdb')) throw new Error('Conecta antes TMDB: hace falta para reconocer cada título.'); toast('Sincronizando…'); await sync2.pull(true); toast(`Sincronizado: ${store.myList().length + store.people().length} favoritos y ${store.laterList().length} para más tarde.`); if (mine === turn) { trDraw(); hold(trBox); } } catch (e) { toast(e.message); } };
      return trBox.replaceChildren(h('p', {}, 'Conectado. En Inicio salen «Recomendadas para ti» y «Más vistas este mes», y en cada ficha, los comentarios.'),
        h('h3', {}, 'Seguir en otro aparato'), h('p', {}, on ? 'Este perfil está igual en todos tus aparatos: lo que dejas a medias, lo visto, Favoritos, Ver más tarde, sagas, actores y lo que no te interesa.' + (at ? ' Última vez: ' + new Date(at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : '') : 'Lo que dejas a medias, lo visto y tus listas, igual en el PC, el móvil y la tele. Enciéndelo en cada aparato, con la misma cuenta. Trakt guarda qué ves y crea tres listas privadas llamadas «Nemo».' + (other ? ` Ahora sincroniza el perfil ${other.name}.` : '')),
        on && sync2.error() ? h('p', { class: 'bad' }, 'La última vez falló: ' + sync2.error()) : '',
        h('div', { class: 'actions' }, on ? h('button', { class: 'main', onclick: go2 }, 'Sincronizar ahora') : null, h('button', { class: on ? '' : 'main', onclick: flip }, on ? 'Dejar de sincronizar' : 'Sincronizar este perfil'), h('button', { onclick: async () => { sync2.reset(); await trakt.drop(); fresh2(); again(); } }, 'Desconectar')));
    }
    const linkBtn = h('button', { class: 'main', onclick: async () => {
      asking = 'tr'; trBox.replaceChildren(busy('Pidiendo un código…')); hold(trBox);
      try { const d = await trakt.ask(), site = webUrl(d.verification_url) || 'https://trakt.tv/activate';
        trBox.replaceChildren(h('p', {}, 'Entra en ', tv ? site.replace(/^https?:\/\//, '') : h('a', { href: site, target: '_blank', rel: 'noopener noreferrer' }, site.replace(/^https?:\/\//, '')), ' y escribe:'), h('div', { class: 'pair' }, tv ? qr(site) : null, h('p', { class: 'pin' }, d.user_code)), busy('Esperando tu confirmación…'));
        if (await trakt.wait(d, () => mine === turn)) { sync2.reset(); await trakt.setOwner(store.profile().id); toast('Trakt conectado. Lo que dejes a medias se sincroniza.'); sync2.pull(true).then(() => toast('Tus listas ya están aquí.'), e => toast(e.message)); fresh2(); return again(); } if (mine === turn) { toast('El código ha caducado. Pide otro.'); asking = ''; trDraw(); hold(trBox); }
      } catch (e) { if (mine === turn) { toast(e.message); asking = ''; trDraw(); hold(trBox); } } } }, 'Entrar con mi cuenta');
    if (trakt.ready()) return trBox.replaceChildren(h('p', {}, 'Claves guardadas: ya tienes «Más vistas este mes» y los comentarios. Entra con tu cuenta para seguir en un aparato lo que dejas a medias en otro y ver tus recomendaciones. Trakt guardará qué ves.'), h('div', { class: 'actions' }, linkBtn, h('button', { onclick: async () => { await trakt.drop(); again(); } }, 'Quitar claves')));
    const a = h('input', { type: 'text', placeholder: 'Client ID', 'aria-label': 'Client ID de Trakt', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off' }), b = h('input', { type: 'password', placeholder: 'Client Secret', 'aria-label': 'Client Secret de Trakt', autocomplete: 'off' });
    trBox.replaceChildren(h('p', {}, 'Trakt pide que cada persona cree su aplicación gratuita: entra, pulsa «New Application» y copia aquí las dos claves. Solo se hace una vez: en tus otros aparatos usa las mismas.'),
      tv ? '' : h('div', { class: 'facts2 mono' }, [['Name', 'Nemo'], ['Redirect uri', 'urn:ietf:wg:oauth:2.0:oob'], ['Javascript (cors) origins', native ? 'https://dgoomeez002-afk.github.io' : location.origin]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
      tv ? h('div', { class: 'mini' }, qr((remote || 'https://trakt.tv/oauth/applications') + (remote ? '#trakt' : '')), h('p', {}, 'Escanéalo para hacerlo desde el móvil.')) : h('a', { class: 'btn', href: 'https://trakt.tv/oauth/applications', target: '_blank', rel: 'noopener noreferrer' }, 'Crear mi aplicación en Trakt'),
      h('form', { class: 'stack', onsubmit: async e => { e.preventDefault(); try { await trakt.setKeys(a.value.trim(), b.value.trim()); toast('Claves guardadas.'); fresh2(); trDraw(); sync(); hold(trBox); } catch (x) { toast(x.message); } } }, a, b, h('div', {}, h('button', { class: 'main' }, 'Guardar'))));
  }
  // Una fila por cuenta, con su estado. Al pulsarla se abre su panel.
  const acc = (id, name, hint, on, body, half) => { const b = lin(name, hint, () => on() ? 'Conectado' : half?.() || 'Sin conectar', () => drawer(b, name, hint, body())), paint = b.paint; b.dataset.acc = id; b.paint = () => { paint(); b.querySelector('.val').classList.toggle('set', on()); }; b.paint(); return b; };
  accs = [acc('ad', 'AllDebrid', 'Tus archivos y enlaces guardados.', () => !!store.secret('alldebrid'), () => { if (asking !== 'ad') adForm(); return adBox; }),
    acc('tm', 'TMDB', 'Carátulas, sinopsis y temporadas.', () => !!store.secret('tmdb'), tm),
    acc('tr', 'Trakt', 'Opcional: sigue en otro aparato lo que dejas a medias, recomendaciones y comentarios.', () => trakt.linked(), () => { if (asking !== 'tr') trDraw(); return trBox; }, () => trakt.ready() && 'Falta entrar')];
  const lines = (...k) => h('div', { class: 'lines' }, k.flat()), hasKeys = !!store.secret('tmdb');
  const catsOf = () => { const v = store.pref('home.genres', null); return v === null ? tmdb.GENRES.movie.map(([id]) => catKey('movie', id)) : v.split(',').filter(Boolean); };
  const LANGS = [['', 'La del vídeo'], ['es', 'Español'], ['en', 'Inglés'], ['ca', 'Catalán'], ['fr', 'Francés'], ['de', 'Alemán'], ['it', 'Italiano'], ['pt', 'Portugués'], ['ja', 'Japonés'], ['ko', 'Coreano']], wide = matchMedia('(min-width:901px)').matches, phoneWide = !tv && matchMedia('(min-width:901px)').matches;
  const heroCats = after => { const rows = ext.rows(), on = () => store.pref('hero.cats', '').split('|').filter(Boolean); return rows.length ? h('div', { class: 'dsub' }, h('p', {}, 'Elige hasta dos catálogos de tus addons:'), rows.map(r => { const b = h('button', { class: 'lin pickone', 'aria-pressed': String(on().includes(r[2])), onclick: () => { let l = on(); if (l.includes(r[2])) l = l.filter(x => x !== r[2]); else if (l.length > 1) return toast('Ya hay dos. Quita uno antes.'); else l.push(r[2]); store.setPref('hero.cats', l.join('|')); store.setPref('hero.src', 'cat'); fresh2(); after?.(); b.setAttribute('aria-pressed', String(l.includes(r[2]))); } }, say(r[0], r[3]), icon('check')); return b; })) : h('p', {}, 'Tus addons no tienen catálogos.'); };
  const portada = () => { const list = [['auto', 'Automática', 'Las tendencias de la semana'], ...(kid ? [] : [['top', 'Top 10 de hoy']]), ['lista', 'De mis favoritos'], ...(kid || !ext.rows().length ? [] : [['cat', 'De mis addons', 'Hasta dos catálogos']]), ['off', 'Sin portada']];
    return lin('Portada', 'La imagen grande de arriba. En automática salen las tendencias.', () => list.find(x => x[0] === heroFrom())?.[1], b => { const box = h('div', { class: 'dlist' }), draw = held => { box.replaceChildren(...list.map(([v, t, n]) => h('button', { class: 'lin pickone', 'data-v': v, 'aria-pressed': String(heroFrom() === v), onclick: () => { store.setPref('home.hero', v !== 'off'); if (v !== 'off') store.setPref('hero.src', v); fresh2(); b.paint(); draw(v); } }, say(t, n), icon('check'))), heroFrom() === 'cat' ? heroCats(b.paint) : ''); if (held) box.querySelector(`[data-v="${held}"]`).focus({ preventScroll: true }); }; draw(); drawer(b, 'Portada', 'La imagen grande de arriba.', box); }); };
  const genresRow = () => lin('Categorías del Inicio', 'Los botones de categorías que salen en Inicio.', () => `${catsOf().length} de ${allCats().length}`, b => drawer(b, 'Categorías del Inicio', 'Marca las que quieras ver.', ['movie', 'series'].map(type => h('div', { class: 'dsub' }, h('h3', {}, type === 'series' ? 'Series' : 'Películas'), h('div', { class: 'swatches' }, tmdb.ALL[type].map(([id, name]) => { const k = catKey(type, id), x = h('button', { 'aria-pressed': String(catsOf().includes(k)), onclick: () => { const l = catsOf(), next = l.includes(k) ? l.filter(y => y !== k) : allCats().map(y => y[0]).filter(y => l.includes(y) || y === k); store.setPref('home.genres', next.join(',')); fresh2(); b.paint(); x.setAttribute('aria-pressed', String(next.includes(k))); } }, name); return x; })))), h('button', { onclick: () => { store.setPref('home.genres', null); fresh2(); b.paint(); closeMenu(); } }, 'Como al principio')));
  const posterRow = () => lin('Pósters', 'Ancho, esquinas, forma y etiquetas de las carátulas.', () => WIDTHS.find(x => x[0] === store.pref('card.w', 1))?.[1], b => {
    const t = { title: 'El faro', type: 'movie', id: '' }, prev = h('div', { class: 'preview' }), mini = (key, def, list) => { const box = h('div', { class: 'swatches' }), draw = () => box.replaceChildren(...list.map(([v, n]) => h('button', { 'aria-pressed': String(store.pref(key, def) === v), onclick: () => { store.setPref(key, v); fresh2(); b.paint(); draw(); show(); [...box.children].find(x => x.textContent === n).focus({ preventScroll: true }); } }, n))); draw(); return box; };
    const show = () => prev.replaceChildren(...[0, 1].map(() => h('span', { class: tall() ? 'card tall' : 'card' }, h('span', { class: 'art' }, tall() ? null : h('b', {}, t.title), h('span', { class: 'flags' }, icon('hearted')))))); show();
    const url = h('input', { type: 'text', inputmode: 'url', placeholder: 'https://…/{type}/{id}.jpg', value: store.pref('card.url', ''), 'aria-label': 'Dirección de los pósters', autocomplete: 'off', spellcheck: 'false' });
    drawer(b, 'Pósters', '', [prev, h('div', { class: 'dsub' }, h('h3', {}, 'Ancho'), mini('card.w', 1, WIDTHS)), h('div', { class: 'dsub' }, h('h3', {}, 'Esquinas'), mini('card.r', 16, RADII)), h('div', { class: 'dsub' }, h('h3', {}, 'Forma'), mini('card.shape', 'tema', [['tema', 'La del tema'], ['horizontal', 'Horizontal'], ['vertical', 'Vertical']])),
      lines(sw('card.labels', 'Título de cada carátula', 'Encima en las horizontales y debajo en las verticales. Los universos siempre lo llevan', labels(), { after: show }), sw('card.logo', 'Logotipo en las horizontales', 'En vez del título escrito', false), sw('card.fav', 'Marcar las favoritas', 'Un corazón en la carátula', true, { after: show }), sw('card.depth', 'Efecto de profundidad', 'Borde iluminado y un brillo suave', false, { after: show })),
      kid ? null : h('div', { class: 'dsub' }, h('h3', {}, 'Pósters de otro servicio'), h('p', {}, 'Para las verticales. {id} es el número de TMDB; también valen {id_type} y {type}. Si falla, sale el de siempre.'), h('form', { class: 'line', onsubmit: e => { e.preventDefault(); const v = url.value.trim(); if (v && (!webUrl(v) || !v.includes('{id}'))) return toast('Tiene que ser una dirección https con {id}.'); store.setPref('card.url', v); fresh2(); toast(v ? 'Guardado.' : 'Quitado.'); } }, url, h('button', { class: 'main' }, 'Guardar')))],
      h('button', { onclick: () => { for (const k of ['card.w', 'card.r', 'card.shape', 'card.labels', 'card.logo', 'card.fav', 'card.depth']) store.setPref(k, undefined); fresh2(); b.paint(); closeMenu(); } }, 'Como al principio'));
  });
  const versions = b => { const log = h('div', { class: 'log' }, busy('Cargando novedades…'));
    update.history().then(l => log.replaceChildren(...l.map((v, n) => { const text = update.notes(v.body); text.hidden = n > 0;
      const x = h('button', { class: 'ver', 'aria-expanded': n ? 'false' : 'true', onclick: () => { text.hidden = !text.hidden; x.setAttribute('aria-expanded', text.hidden ? 'false' : 'true'); } }, h('strong', {}, v.name), h('small', {}, [native?.version?.() === v.version && 'la que tienes', v.date].filter(Boolean).join(' · ')));
      return h('div', {}, x, text); })), e => log.replaceChildren(busy(e.message)));
    drawer(b, 'Actualizaciones', native?.version ? 'Tienes Nemo ' + native.version() + '.' : 'En el navegador se actualiza solo al abrirlo. Si sale una versión nueva mientras lo tienes abierto, te avisa.', [native?.version ? h('button', { class: 'main', onclick: async e => { const x = e.currentTarget; x.disabled = true; try { if (!await update.check(true)) toast('Ya tienes la última versión.'); else closeMenu(false); } catch (z) { toast(z.message); } x.disabled = false; } }, 'Buscar actualizaciones') : null, log]); };
  const guide = b => { const s = setupState(), step = (ok, name, text, to) => h('a', { class: 'lin', href: to, onclick: () => closeMenu(false) }, h('span', { class: 'dot' + (ok ? ' ok' : '') }, ok ? icon('check') : ''), say(name, text), icon('next')); drawer(b, 'Guía de configuración', 'Lo que ya está hecho sale con una marca.', [step(s.tmdb, 'Conectar TMDB', 'Carátulas, sinopsis y catálogo', '#/ajustes/conectores'), step(s.addons.length > 0, 'Añadir un addon', 'De dónde salen las fuentes', '#/ajustes/addons'), step(s.alldebrid, 'Conectar AllDebrid', 'Tus archivos y enlaces guardados', '#/ajustes/conectores'), step(s.profiles.length > 1, 'Crear perfiles', 'Uno para cada persona de casa', '#/ajustes/perfiles'), step(s.trakt, 'Conectar Trakt', 'Opcional: recomendaciones y comentarios', '#/ajustes/conectores'), ...(tv ? [step(false, 'Hacerlo desde el móvil', 'Escaneando un código', '#/movil')] : [])]); };
  const desk = native?.desk, dk = (k, name, hint) => { const b = h('button', { class: 'switch lin', role: 'switch', 'data-hint': hint, onclick: () => { desk.set(k, !(b.getAttribute('aria-checked') === 'true')); b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true')); if (k === 'gl') toast('Se aplica al volver a abrir Nemo.'); } }, say(name, hint), h('i', {})); b.setAttribute('aria-checked', String(!!desk.get(k))); return b; };
  const sizeRow = sizable ? choose(SIZE, 'Tamaño de la interfaz', 'Lo grande que se ve todo en este aparato.', SIZES.map(([w, n]) => [w, n]), 1440, { after: scale }) : null;
  const names4 = { apariencia: ['Apariencia', () => lines(
      choose('look', 'Tema de la app', 'Se ve al momento en toda la app. Clásico lleva carátulas verticales. El color sigue siendo el de tu perfil.', LOOKS.map(([id, n]) => [id, n, '', mock(id)]), 'nemo'),
      lin('Color', 'Colores listos, paleta y ajuste exacto.', () => THEMES.find(x => x[0] === store.pref('theme', ''))?.[1] || store.pref('theme', ''), b => { const box = drawer(b, 'Color', '', colorPicker()); popup.done = () => b.paint(); box.classList.add('wider'); }),
      sizeRow, posterRow(),
      [choose('hero.size', 'Tamaño de la portada', 'Lo alta que es la imagen grande que va pasando en Inicio.', [['', 'Grande', '', look3('g')], ['media', 'Mediana', '', look3('m')], ['baja', 'Pequeña', '', look3('p')]], ''),
        wide ? choose('hero.side', 'Al lado de la portada', 'La portada se estrecha y deja sitio a la derecha.', [['', 'Nada', 'Ocupa todo el ancho', look3('m')], ['universos', 'Universos', 'Los que elijas en Inicio › Universos', look3('u')]], '') : null],
      choose('bg.home', 'Fondo de Inicio', 'Cómo se mezcla la portada con el resto de la pantalla.', FONDOS, 'normal'), choose('bg.page', 'Fondo de las fichas', 'Cómo se ve la imagen detrás de cada título.', FONDOS, 'normal'),
      !wide ? choose('bar.style', 'Estilo del menú', 'La barra de abajo, con nombres o solo con iconos.', [['abierta', 'Con nombres'], ['compacta', 'Solo iconos']], 'abierta') : null,
      wide ? [choose('bar.pos', 'Menú', 'Arriba o en un lateral, solo en pantallas anchas.', [['arriba', 'Arriba'], ['lado', 'En el lateral']], 'arriba'), choose('bar.style', 'Estilo del menú', 'Con nombres, solo con iconos o que se encoja solo.', [['abierta', 'Siempre con nombres'], ['compacta', 'Solo iconos'], ['adaptable', 'Adaptable', 'Se encoge al bajar; en el lateral, se abre al acercar el ratón']], 'abierta')] : null,
      kid ? null : sw('tab.alldebrid', 'AllDebrid en el menú', 'Si lo quitas, tus archivos siguen en Descargas › Mis archivos. En el móvil están siempre ahí.', true),
      kid ? null : sw('tab.descargas', 'Descargas en el menú', 'Si lo quitas, siguen en Ajustes › Descargas.', true),
      phoneWide ? [...(matchMedia('(any-hover:hover)').matches ? [sw('hover.on', 'Vista previa al pasar el ratón', 'Una ficha más grande al dejar el ratón sobre una carátula.', false), choose('hover.wait', 'Espera de la vista previa', 'Cuánto hay que dejar el ratón encima.', [[.5, 'Medio segundo'], [1, '1 segundo'], [2, '2 segundos'], [3, '3 segundos']], 1)] : []),
        kid ? null : [sw('hover.trailer', 'Tráiler en la vista previa', 'Si hay uno disponible.', false), sw('hover.sound', 'Tráiler con sonido', 'Apagado, suena en silencio.', false), choose('hover.from', 'Dónde empieza el tráiler', 'Para saltarse los rótulos del principio.', [[0, 'Desde el principio'], [5, 'A los 5 segundos'], [10, 'A los 10 segundos'], [20, 'A los 20 segundos'], [30, 'A los 30 segundos']], 0)]] : null,
      tv ? null : lin('Icono de la app', native?.desk ? 'El de la ventana de Nemo.' : hand ? 'En el móvil Android se queda el original.' : 'El que se pone al añadir Nemo a la pantalla de inicio.', () => ICONSET.find(x => x[0] === store.shared('icon', ''))?.[1], b => drawer(b, 'Icono de la app', hand ? 'Android no deja cambiarlo sin perder el acceso directo: aquí solo cambia dentro de la app.' : native?.desk ? 'Cambia el de la ventana y la barra de tareas mientras está abierto.' : 'En el iPhone, elígelo y después vuelve a añadir Nemo a la pantalla de inicio.', h('div', { class: 'iconset' }, ICONSET.map(([id, n]) => h('button', { 'aria-pressed': String(store.shared('icon', '') === id), onclick: e => { store.setShared('icon', id); appIcon(); b.paint(); [...e.currentTarget.parentElement.children].forEach(x => x.setAttribute('aria-pressed', String(x === e.currentTarget))); } }, h('img', { src: iconFile(id), alt: '' }), n))))))],
    inicio: ['Inicio', () => lines(portada(), lin('Filas del Inicio', 'Enciende, apaga y ordena las filas de este perfil.', null, b => sorter(b, 'Filas del Inicio', tv ? 'Las flechas suben o bajan cada fila.' : 'Arrastra por los puntos para cambiar el orden.', homeRows, 'home.order', 'home.', shows, () => { for (const [id] of [...HOME, ...HOMEKID]) store.setPref('home.' + id, undefined); store.setPref('home.order', ''); })), !hasKeys ? null : lin('Universos', 'Cuáles salen y en qué orden: Marvel, Star Wars, Pixar…', () => { const l = WORLDORDER(); return l.filter(w => worldOn(w.id)).length + ' de ' + l.length; }, b => { sorter(b, 'Universos', 'Enciende los que quieras ver y ponlos en tu orden.', () => WORLDORDER().map(w => [w.id, w.name]), 'world.order', 'world.', worldOn, () => { for (const w of tmdb.WORLDS) store.setPref('world.' + w.id, undefined); store.setPref('world.order', ''); }); popup.done = () => b.paint(); }), kid || !hasKeys ? null : genresRow(),
      kid || !hasKeys ? null : lin('Lo que no me interesa', 'Géneros que no quieres que salgan: anime, terror, realities…', () => tmdb.offNames().slice(0, 2).join(', ') + (tmdb.offNames().length > 2 ? '…' : '') || 'Nada', b => offBox(b)),
      sw('home.endless', 'Catálogo infinito', 'Las filas siguen cargando títulos al llegar al final.', false), sw('home.out', 'Solo lo ya estrenado', 'Oculta películas y series que aún no han salido.', false), kid ? null : [sw('home.kind', 'Tipo en las filas de addons', 'Pone «Películas» o «Series» junto al nombre.', false), sw('onlyPlayable', 'Ocultar películas sin fuentes', 'Si abres una y ningún addon tiene nada, deja de salir durante 12 horas.', true)], tv || kid ? null : sw('hero.trailer', 'Tráiler en la portada', 'Sin sonido, si hay uno disponible.', false))],
    ficha: ['Ficha', () => lines(lin('Apartados de la ficha', 'Reparto, tráileres, detalles, colección…', null, b => sorter(b, 'Apartados de la ficha', tv ? 'Las flechas suben o bajan cada apartado.' : 'Arrastra por los puntos para cambiar el orden.', () => ordered(kid ? PARTS.filter(x => !['trailers', 'comentarios'].includes(x[0])) : PARTS, 'page.order'), 'page.order', 'page.', id => store.pref('page.' + id, true), () => { for (const [id] of PARTS) store.setPref('page.' + id, undefined); store.setPref('page.order', ''); })),
      sw('page.tabs', 'Apartados en pestañas', 'Una fila de botones para pasar de uno a otro.', false), sw('page.rate', 'Nota de los títulos', 'La de TMDB.', true), choose('page.eprate', 'Nota de los episodios', 'La de TMDB.', [['ver', 'Mostrar'], ['vistos', 'Solo en los vistos'], ['no', 'Ocultar']], 'ver'),
      choose('page.eps', 'Episodios', 'Cómo se ven en la ficha de una serie.', [['lista', 'Lista', 'Uno debajo de otro, con su sinopsis'], ['tarjetas', 'Tarjetas', 'Con la imagen grande']], 'lista'), sw('page.blur', 'Difuminar los no vistos', 'La imagen de los episodios que no has visto, para no destripar nada.', false), sw('page.shuffle', 'Episodio al azar', 'Un botón para ver cualquiera de la serie.', false), tv || kid ? null : sw('page.trailer', 'Tráiler en la cabecera', 'Sin sonido, detrás de la ficha.', false))],
    reproduccion: ['Reproducción', () => lines(tv ? sw('play.down', 'La flecha ▼ abre audio y subtítulos', 'Apagado, ▲ y ▼ llevan a los botones del vídeo: 10 segundos, volumen, audio y subtítulos…', false) : null, tv ? sw('play.rate', 'Igualar frecuencia de imagen', 'La tele cambia a la del vídeo para que el movimiento sea más suave. Puede verse negro un segundo al empezar.', false) : null, sw('play.thumbs', 'Miniaturas en la barra de tiempo', 'Imágenes del vídeo al buscar un punto.', true), choose('play.back', 'Retroceder al reanudar', 'Vuelve un poco atrás al seguir viendo algo.', [[0, 'No'], [5, '5 segundos'], [10, '10 segundos'], [20, '20 segundos'], [30, '30 segundos']], 0),
      sw('autonext', 'Siguiente episodio automático', 'Al acabar empieza solo, con la calidad y el idioma más parecidos.', true), sw('src.retry', 'Probar otra fuente si falla', 'Si un vídeo no se abre o se corta, pasa solo a la más parecida.', true), sw('play.info', 'Sinopsis al pausar', 'Título y argumento mientras está en pausa.', true), sw('src.tags', 'Etiquetas en el reproductor', '4K, HDR, Dolby… bajo el título.', true), kid ? null : sw('play.vote', 'Pedir la nota al terminar', 'Del 1 al 10. Se guarda en tu perfil.', false), !tv && !kid && (native?.open || iPhone) ? sw('play.out', 'Reproducir siempre en otra app', iPhone ? 'Abre VLC directamente.' : 'Abre tu reproductor directamente.', false) : null)],
    audio: ['Audio y subtítulos', () => lines(choose('lang.audio', 'Idioma del audio', 'El que se elige al empezar. En cada serie se recuerda lo último que pongas.', LANGS, ''), choose('lang.text', 'Subtítulos', 'Los que se ponen al empezar, si el vídeo o tus addons los tienen.', [['', 'Los del vídeo'], ['off', 'Desactivados'], ...LANGS.slice(1)], ''), choose('sub.size', 'Tamaño de los subtítulos', '', [[.75, 'Pequeño'], [1, 'Normal'], [1.3, 'Grande'], [1.65, 'Muy grande']], 1), sw('sub.back', 'Fondo en los subtítulos', 'Una caja oscura detrás del texto.', false))],
  };
  const panels = {
    conectores: ['Claves y addons', () => [lines(accs),
      h('section', { id: 'addons' }, h('h2', {}, 'Addons'), h('p', {}, 'Addons de Stremio con enlaces directos. Respondes de lo que añadas.'),
        h('div', { class: 'addrow' }, form('Dirección del addon', 'https://…/manifest.json', { type: 'text', inputmode: 'url' }, 'Añadir', async v => (await ext.install(v)).name + ' añadido.'),
          byPhone()), addonList), // el botón de boton.js, junto a «Añadir»
      lines(lin('Cómo se ven las fuentes', 'Tamaño, etiquetas y logotipo.', null, b => { const box = h('div', { class: 'swatches' }), draw = () => box.replaceChildren(...[['arriba', 'Arriba'], ['abajo', 'Abajo']].map(([v, n]) => h('button', { 'aria-pressed': String(store.pref('src.pos', 'arriba') === v), onclick: () => { store.setPref('src.pos', v); fresh2(); draw(); box.querySelector('[aria-pressed=true]').focus({ preventScroll: true }); } }, n))); draw();
        drawer(b, 'Cómo se ven las fuentes', '', [lines(sw('src.size', 'Tamaño del archivo', 'Junto a la calidad de cada fuente', true), sw('src.logo', 'Logotipo del addon', 'Junto a su nombre', false, { after: v => v && ext.logos() })), h('div', { class: 'dsub' }, h('h3', {}, 'Etiquetas de calidad e idioma'), box)]); })),
      h('p', { class: 'fine' }, store.encrypted() ? 'Todo se guarda cifrado en este aparato.' : 'Aviso: aquí no se puede cifrar. Tus claves se guardan sin cifrar en este aparato.')]],
    ...names4,
    perfiles: ['Perfiles', () => { listPeople(); return h('section', {}, h('h2', {}, 'Perfiles'), h('p', {}, 'Cada perfil guarda sus colores, su Inicio, sus favoritos y lo que ha dejado a medias. Las cuentas y los addons son comunes.'), people, lines(sw('remember', 'Recordar el último perfil', 'Al abrir Nemo entra solo en él, si no tiene PIN.', false, { shared: true }))); }],
    ...(tv ? { movil: ['Desde el móvil', () => { drawState(); return h('section', {}, h('h2', {}, 'Configurar desde el móvil'), remote
      ? h('div', { class: 'pair' }, qr(remote), h('div', { class: 'stack' }, h('p', {}, 'Con el móvil en la misma wifi que la tele, abre la cámara y apunta al código. Podrás conectar tus cuentas y enviar addons.'), h('p', {}, 'Deja esta pantalla abierta hasta terminar.'), h('p', { class: 'facts' }, remote), state))
      : h('p', {}, 'La tele no detecta la red local. Conéctala a la misma wifi que el móvil y vuelve a entrar en Ajustes.')); }] } : {}),
    descargas: ['Descargas', () => [h('h2', {}, 'Descargas'), downBox()]],
    ...(tv ? {} : { abrir: ['Abrir un vídeo', openBox] }),
    sistema: ['Sistema', () => [lines(lin('Actualizaciones', 'Qué ha cambiado en cada versión.', () => native?.version ? 'Versión ' + native.version() : '', versions), kid ? null : [lin('Copia de seguridad', 'Perfiles, favoritos y lo que está a medias.', null, b => drawer(b, 'Copia de seguridad', '', tv ? h('p', {}, 'En la tele se hace desde el móvil: escanea el código de Ajustes › Perfiles.') : backupBox())),
      lin('Liberar caché', 'Listas y datos guardados del catálogo. No borra tus ajustes.', null, Object.assign(async () => { for (const k of ['nemo.empty', 'nemo.ages', 'nemo.worlds', 'nemo.sagacards']) try { localStorage.removeItem(k); } catch { /* da igual */ } tmdb.forget(); trakt.forget(); kept.clear(); toast('Caché vacía. Nemo se vuelve a abrir.'); setTimeout(() => location.reload(), 1200); }, { none: true })),
      lin('Vaciar «Seguir viendo»', 'Quita todo lo que está a medias de Inicio. Se conserva por dónde ibas.', null, b => openMenu(b, 'Vaciar «Seguir viendo»', 'Deja de salir en Inicio, pero al abrir un título sigue donde lo dejaste.', [['Cancelar', null], ['Vaciar', () => { store.watching().forEach(sync2.gone); store.clearWatching(); kept.clear(); toast('Hecho.'); }]])), lin('Guía de configuración', 'Los pasos para dejarlo todo listo.', null, guide)],
      desk ? [dk('tray', 'Cerrar a la bandeja', 'Al cerrar la ventana, Nemo sigue junto al reloj.'), dk('gl', 'Usar OpenGL', 'Puede arreglar parpadeos con algunas tarjetas gráficas. Se aplica al volver a abrir.')] : null, tv || hand ? null : [sw('pad', 'Mando de consola', 'Para moverte por Nemo y controlar el vídeo.', true, { shared: true }), sw('sounds', 'Sonidos al moverte', 'Con el teclado o el mando.', false, { shared: true })]),
      h('p', { class: 'fine' }, 'Nemo usa la API de TMDB, pero no está avalada ni certificada por TMDB. Tiempos de introducción de TheIntroDB (theintrodb.org) e IntroDB (introdb.app). En el navegador, los formatos de vídeo los lee Mediabunny (MPL-2.0).')]],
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
  if (kid) for (const k of Object.keys(panels)) if (!['apariencia', 'inicio', 'ficha', 'reproduccion', 'audio', 'sistema'].includes(k)) delete panels[k];
  const toAddons = part === 'addons'; part = { personalizacion: 'apariencia', catalogo: 'inicio', versiones: 'sistema', addons: 'conectores' }[part] || part; if (!panels[part]) part = 'apariencia';
  const SHORT = { conectores: 'Claves', apariencia: 'Aspecto', reproduccion: 'Vídeo', audio: 'Idioma', abrir: 'Abrir' }, PIC = { conectores: 'key', apariencia: 'paint', inicio: 'home', ficha: 'page', reproduccion: 'play', audio: 'subs', perfiles: 'person', movil: 'phone', descargas: 'save', abrir: 'film', sistema: 'gear' }, panel = h('div', { class: 'panel' });
  const menu = h('nav', { class: 'parts', 'aria-label': 'Apartados de Ajustes' }, Object.entries(panels).map(([id, [name]]) => h('button', { 'data-part': id, onclick: () => open(id) }, icon(PIC[id]), h('span', { class: 'lname' }, name), h('span', { class: 'sname', 'aria-hidden': 'true' }, SHORT[id] || name))));
  function open(id) {
    part = id; history.replaceState(history.state, '', '#/ajustes/' + id); if (here) here.hash = location.hash;
    [...menu.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.part === id ? 'true' : 'false'));
    panel.dataset.part = id; panel.replaceChildren(...[panels[id][1]()].flat().filter(Boolean)); if (twoUp()) lighten(id); scrollTo(0, 0);
  }
  // En el móvil: el nombre del apartado arriba, las cuentas plegadas y los textos largos recogidos.
  function lighten(id) {
    if (panel.querySelector('h2')?.textContent !== panels[id][0]) panel.prepend(h('h2', { class: 'ptitle' }, panels[id][0]));
    panel.querySelectorAll('section>p,.panel>p').forEach(p => { if (p.textContent.length < 90 || p.textContent.startsWith('Aviso')) return; p.classList.add('cut'); p.after(h('button', { class: 'readmore', onclick: e => { p.classList.remove('cut'); e.currentTarget.remove(); } }, 'Leer más')); });
  }
  // La explicación de un interruptor sale debajo al tocarlo.
  panel.addEventListener('click', e => { const b = e.target.closest('.lin.switch'); if (!b) return; panel.querySelectorAll('.told').forEach(x => x !== b && x.classList.remove('told')); b.classList.add('told'); });
  view.replaceChildren(h('div', { class: 'prefs' }, h('div', { class: 'pside' }, h('h1', {}, 'Ajustes'), menu), panel));
  open(part); if (toAddons) requestAnimationFrame(() => document.getElementById('addons')?.scrollIntoView({ block: 'center' }));
}

// ---------- navegación ----------
// Cada pantalla visitada se guarda tal cual para volver a ella con Atrás en el mismo punto.
history.scrollRestoration = 'manual';
const kept = new Map(); let here = null, serial = 0;
// Las pestañas del menú se guardan aparte: al volver a una sale como estaba, al instante, sin pedir nada. A la media hora se rehace.
const TABS = ['', 'series', 'peliculas', 'buscar', 'alldebrid'], tabbed2 = new Map(), TAB_LIFE = 1800000; kept.clear = () => { tabbed2.clear(); ready.clear(); warmHero.clear(); Map.prototype.clear.call(kept); };
const listKey = () => JSON.stringify([store.myList().map(t => t.id), store.laterList().map(t => t.id), store.sagas().map(x => [x.id, x.fav, x.late])]);
// Películas y Series cambian sus filas en cada visita nueva: se eligen antes y se adelantan las dos primeras, para que al entrar ya estén.
const ready = new Map();
function rowsFor(type) {
  const l = ready.get(type) || tmdb.varied(type).map(([n, f]) => { let first = null; const g = p => { if (p === 1 && first) { const x = first; first = null; return x; } return f(p); }; g.warm = () => { first = f(1); first.catch(() => { first = null; }); return first; }; return [n, g]; }); ready.delete(type); return l;
}
function getReady() {
  if (!here || here.page !== '' || document.hidden || store.kid() || !store.secret('tmdb') || navigator.connection?.saveData || document.querySelector('.player')) return;
  for (const type of ['series', 'movie']) { if (ready.has(type) || tabbed2.has(type === 'movie' ? 'peliculas' : 'series')) continue; const l = rowsFor(type); ready.set(type, l); const top = heroLoad(type)(); warmHero.set(type, top); top.catch(() => warmHero.delete(type)); for (const [, g] of l.slice(0, 2)) g.warm().then(x => { for (const t of x.slice(0, 4)) { const src = tall() ? t.poster : t.thumb; if (src) new Image().src = src; } }, () => {}); }
}
// Al apoyar el dedo en una carátula ya se va pidiendo su ficha; si era para deslizar, no.
let tapped = null, wish = 0; const early = c => { const t = c?.item; if (t && /^tmdb:\d/.test(t.id || '') && ['movie', 'series'].includes(t.type) && store.secret('tmdb')) tmdb.meta(t.type, t.id).catch(() => {}); };
const later2 = (c, ms) => { clearTimeout(wish); if (c?.item) wish = setTimeout(() => early(c), ms); }, drop2 = () => clearTimeout(wish);
addEventListener('pointerdown', e => later2(e.target.closest?.('.card'), 70), { passive: true }); addEventListener('pointercancel', drop2, { passive: true });
if (tv) addEventListener('focusin', e => later2(e.target.closest?.('.card'), 600)); else addEventListener('pointerover', e => { if (e.pointerType === 'mouse') later2(e.target.closest?.('.card'), 140); }, { passive: true });
addEventListener('click', e => { const c = e.target.closest?.('.card'); tapped = c?.item ? { item: c.item, at: Date.now() } : null; if (c) { drop2(); early(c); } }, true);
const plays = store.stamp;
function leave() {
  if (!here) return;
  const p = here.page; let el = document.activeElement; if (!view.contains(el)) el = here.touched?.isConnected ? here.touched : null;
  if (!['', 'series', 'peliculas', 'genero', 'universo', 'sagas', 'saga', 'fila', 'persona', 'quevemos', 'buscar', 'alldebrid', 't'].includes(p)) return;
  const snap = { at: here.at || Date.now(), lists: here.lists, hash: here.hash, page: p, mine: turn, el, y: scrollY, nodes: [...view.childNodes], rows: view.matches('.rows'), ficha: document.documentElement.classList.contains('ficha'),
    paper: here.paper, slid: [...view.querySelectorAll('.row,.opts,.eps,.chips,.cats')].map(e => [e, e.scrollLeft, e.scrollTop]), seen: plays() };
  kept.set(here.n, snap); if (TABS.includes(p) && (here.hash || '#/') === '#/' + p && !view.querySelector(':scope>.note')) tabbed2.set(p, snap);
  if (kept.size > 8) kept.delete(kept.keys().next().value);
}
view.addEventListener('click', e => { if (here) here.touched = e.target.closest('a,button'); }, true);
// Rehace solo la fila «Seguir viendo». Devuelve dónde debe quedar la selección.
function reshelf(el) {
  const old = view.querySelector('.watching'), l = here.page ? [] : unfinished(), key = old?.contains(el) ? el.item?.key : null, fresh = l.length ? resumeShelf(l) : null;
  if (old) fresh ? old.replaceWith(fresh) : old.remove(); else if (fresh) (view.querySelector('.shelf') || view.lastChild)?.before(fresh);
  if (key) el = [...fresh?.querySelectorAll('.card') || []].find(c => c.item.key === key) || fresh?.querySelector('.card') || null;
  return el;
}
function comeBack(k, tab) {
  here.at = k.at; here.lists = k.lists;
  turn = k.mine; view.classList.toggle('rows', k.rows); document.documentElement.classList.toggle('ficha', k.ficha);
  view.replaceChildren(...k.nodes); remark(); for (const b of view.querySelectorAll('.optsave')) b.paint?.(); view.querySelectorAll('.film .yt').forEach(f => f.remove()); if (k.paper) sheet2(...k.paper); else paper('');
  let el = k.el;
  if (k.rows && k.seen !== plays()) el = reshelf(el);
  view.querySelectorAll('.shelf').forEach(s => { if (s.load && s.querySelector('.busy')) near.observe(s); });
  k.slid.forEach(([e, x, y]) => { e.scrollLeft = x; e.scrollTop = y; });
  scrollTo(0, tab && tv ? 0 : k.y); view.querySelector('.hero')?.wake?.();
  if (tab) { if (tv && !document.querySelector('#bar').contains(document.activeElement)) ((k.page === '' && view.querySelector('.hero .actions>*')) || document.querySelector('#bar [aria-current]'))?.focus({ preventScroll: true }); return; }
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
    small && tv ? smallBtn() : '',
    canOpen() ? h('a', { class: 'round wide roomy', href: '#/ajustes/abrir', 'aria-label': 'Abrir un vídeo', title: 'Abrir un vídeo' }, icon('film')) : '',
    h('a', { class: 'round', href: '#/ajustes', 'aria-label': 'Ajustes', 'aria-current': here?.page === 'ajustes' ? 'page' : null }, icon('gear')));
}
// ---------- el vídeo en pequeño, con el mando ----------
// Al hacerlo pequeño queda elegido: OK lo agranda y las flechas vuelven a la página. Se vuelve a él con ▶ o ▼ cuando ya no hay nada más en esa dirección,
// con Atrás en Inicio, desde el botón de arriba o manteniendo Atrás en cualquier sitio.
let small = null, smallFrom = null;
const offSmall = () => { const to = smallFrom?.isConnected && smallFrom.getClientRects().length ? smallFrom : view.querySelector('a[href],button') || document.querySelector('#bar [aria-current]'); to?.focus({ preventScroll: true }); if (to && !nav.on.focus(to)) to.scrollIntoView({ block: 'nearest' }); return true; };
const toSmall = () => { if (!tv || !small || document.querySelector('.overlay')) return false; if (document.activeElement !== small) { if (document.activeElement !== document.body) smallFrom = document.activeElement; small.focus({ preventScroll: true }); } return true; };
addEventListener('nemo:mini', e => {
  const was = small, had = tv && document.activeElement?.classList.contains('smallbtn'), lost = tv && was && !was.isConnected && document.activeElement === document.body; small = e.detail; document.documentElement.classList.toggle('mini-on', !!small); if (!tv) return;
  if (here) { drawSide(); if (had) document.querySelector('.smallbtn,#side a')?.focus({ preventScroll: true }); }
  if (small && !small.held) { small.held = true; const b = small; onHold(b, () => { if (b === small) smallMenu(b); }); }
  if (small?.fresh) { small.fresh = false; toSmall(); }
  if (lost) setTimeout(() => { if (document.activeElement === document.body && !document.querySelector('.overlay')) small ? small.focus({ preventScroll: true }) : offSmall(); }, 60); // se ha cerrado, o ha empezado el siguiente episodio
});
globalThis.__small = () => { if (small) { closeMenu(false); small?.big(); } };
if (tv) {
  const step = nav.on.step, edge = nav.on.edge;
  nav.on.step = (key, el) => { if (!small || document.querySelector('.overlay')) return step(key, el); if (el === small) return offSmall(); const done = step(key, el); return done && key === 'ArrowDown' && document.activeElement === el ? toSmall() : done; };
  nav.on.edge = (key, el) => edge(key, el) || (['ArrowRight', 'ArrowDown'].includes(key) && toSmall());
}
function smallBtn() { const b = h('button', { class: 'round wide smallbtn', 'aria-label': 'Volver al vídeo', title: 'Volver al vídeo', onclick: () => small?.big() }, icon('pip')); onHold(b, () => smallMenu(b)); return b; }
function smallMenu(from) { const b = small, s = b?.remote.state(); if (b) openMenu(from, 'El vídeo en pequeño', b.getAttribute('aria-label'), [['Volver a pantalla completa', () => b.big()], [s.playing ? 'Pausar' : 'Reproducir', () => b.remote.cmd(s.playing ? 'pause' : 'play')], ['Más grande', () => b.size(1.25)], ['Más pequeño', () => b.size(.8)], ['Cerrar el vídeo', () => b.close()]]); }
function drawTabs() {
  const both = store.pref('tab.alldebrid', true) && !matchMedia('(max-width:900px)').matches, now = href => href === '#/' + (here.page === 'alldebrid' && !both ? 'descargas' : here.page) ? 'page' : null;
  document.getElementById('nav').replaceChildren(h('a', { class: 'round wide', href: '#/buscar', 'aria-label': 'Buscar', 'aria-current': now('#/buscar') }, icon('search')),
    h('div', { class: 'tabs' }, tabs.filter(([href]) => !['#/alldebrid', '#/descargas'].includes(href) || (!store.kid() && store.pref('tab.' + href.slice(2), true))).map(([href, t, c, i, pic]) => h('a', { href, class: href === '#/descargas' ? 'downlink' + (downs.some(x => x.state === 'baja') ? ' busy' : '') : c, title: i ? null : t, 'aria-label': i ? t : null, 'aria-current': now(href) }, i ? icon(i) : [h('span', { class: 'tpic' }, icon(pic)), h('span', { class: 'tname' }, t)]))));
}
let readyT = 0;
function route() {
  closePlayer(); closeMenu(false); native?.setupStop?.(); if (pairing?.line) { pairing.line.stop(); pairing = null; } leave(); clearSpot(); clearTimeout(heroTimer); view.classList.remove('rows'); document.documentElement.classList.remove('ficha');
  const [p = '', ...r] = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  const known = history.state?.n, n = known ?? ++serial, back = known != null && here && known < here.n; serial = Math.max(serial, n);
  if (known == null) { history.replaceState({ n }, ''); for (const k of kept.keys()) if (k > n) kept.delete(k); }
  here = { n, page: p, hash: location.hash, at: Date.now(), lists: listKey() };
  const mine = turn = ++unique, saved = back ? kept.get(n) : null;
  drawTabs();
  drawSide(); if (['', 't'].includes(p)) sync2.soon();
  if (saved && saved.hash === location.hash && (p !== 't' || saved.seen === plays())) return comeBack(saved);
  const tab = !back && TABS.includes(p) && !r.length && tabbed2.get(p); if (tab && Date.now() - tab.at < (p === 'alldebrid' ? 120000 : TAB_LIFE) && (p !== '' || tab.lists === listKey())) return comeBack(tab, true);
  if (!['', 't', 'series', 'peliculas'].includes(p)) paper('');
  scrollTo(0, 0); if (p === '') { clearTimeout(readyT); readyT = setTimeout(getReady, 2500); }
  if (tv && p !== 't' && p !== '' && !document.querySelector('#bar').contains(document.activeElement)) document.querySelector('#bar [aria-current]')?.focus({ preventScroll: true });
  const run = { '': home, series: m => browse(m, 'series'), peliculas: m => browse(m, 'movie'), genero: genrePage, persona: personPage, quevemos: m => { history.replaceState(history.state, '', '#/buscar'); here.page = 'buscar'; here.hash = '#/buscar'; drawTabs(); return search(m); }, universo: worldPage, sagas: sagasPage, saga: sagaPage, fila: rowPage, descargas: downPage, buscar: search, lista: list, t: detail, alldebrid: debrid, ajustes: settings, movil: phone, copia: receive, enviar: give, enlazar: linkPage }[store.kid() && ['alldebrid', 'descargas', 'movil', 'copia', 'enviar'].includes(p) ? '' : p] || home;
  Promise.resolve().then(() => run(mine, ...r)).catch(e => { if (mine === turn) document.documentElement.classList.remove('ficha'); if (mine === turn) view.replaceChildren(note('No se ha podido cargar', e.message, h('button', { class: 'main', onclick: route }, 'Reintentar'), link('#/', 'Inicio'))); });
}
// Al girar una tablet o cambiar el ancho de la ventana se pasa de un diseño a otro: la página se vuelve a dibujar. Con algo abierto o escribiendo, espera.
if (!tv) {
  const broad = matchMedia('(min-width:901px)'); let drawn = broad.matches, timer = 0;
  const redraw = () => {
    clearTimeout(timer); if (drawn === broad.matches || !here) return; const el = document.activeElement;
    if (document.querySelector('.overlay') || (el?.matches('input,select,textarea') && view.contains(el) && (el.value || matchMedia('(pointer:coarse)').matches))) { timer = setTimeout(redraw, 700); return; }
    drawn = broad.matches; kept.clear(); if (!['', 'series', 'peliculas', 't', 'buscar', 'ajustes'].includes(here.page)) return;
    const y = scrollY, mine = unique + 1; route(); if (here.page !== 't') setTimeout(() => { if (turn === mine && scrollY < 5) scrollTo(0, y); }, 500);
  };
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(redraw, 250); });
}
// Atrás en la primera pantalla: la app de Android no se cierra sin preguntar.
let exitAt = 0;
function askExit() {
  if (!native?.exit) return false;
  exitAt = Date.now(); openMenu(document.activeElement, '¿Quieres salir de Nemo?', '', [['No', null], ['Sí, salir', () => native.exit()]]); popup.box.dataset.leave = '1'; return true;
}
globalThis.__back = () => { const onSmall = tv && small && document.activeElement === small; if (onSmall) offSmall(); if (popup?.box.dataset.leave && Date.now() - exitAt < 1800) { exitAt = Date.now(); return true; } // pulsando sin parar, la pregunta se queda
  const cp = document.querySelector('.castpop'); if (cp) { cp.back(); return true; } if (closeMenu() || backPlayer() || closeWho() || update.close()) return true; if (choosing) return askExit(); if (tv && scrollY > 150) { toTop(); return true; } if (location.hash.replace(/^#\/?/, '')) { history.length > 1 ? history.back() : go('#/'); return true; } return (!onSmall && toSmall()) || askExit(); };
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
  const lastOne = store.profiles().find(p => p.id === store.lastProfile());
  if (store.profiles().length < 2) enterAs(store.profiles()[0].id); else if (store.profiles().some(p => p.id === now)) enterAs(now); else if (store.shared('remember', false) && lastOne && !lastOne.pin) enterAs(lastOne.id); else who(false);
  window.__nemoReady = true;
  sync2.start((ids, lists) => { // ha llegado algo de otro aparato
    if (!here) return; if (lists) kept.clear(); if (document.querySelector('.player,.overlay')) return;
    if (lists && ((here.page === 'lista') || (here.page === '' && (!tv || document.activeElement === document.body || document.querySelector('#bar').contains(document.activeElement))))) { const y = scrollY; route(); setTimeout(() => scrollTo(0, y), 400); return; }
    if (here.page === '') { const was = document.activeElement, el = reshelf(was); if (el && el !== was && !was.isConnected) el.focus({ preventScroll: true }); }
    else if (here.page === 't' && document.activeElement === document.body && ids.some(id => decodeURIComponent(location.hash).includes(id))) { const y = scrollY; kept.clear(); route(); setTimeout(() => scrollTo(0, y), 400); }
  });
  sync2.soon(); update.start(); finishPin(); startDown().catch(() => {}); pad.start(() => globalThis.__back()); appIcon();
});
if (!native && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
