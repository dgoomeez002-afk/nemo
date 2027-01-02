// Interfaz del reproductor, común a la tele, el PC y el iPhone. El vídeo lo pone engine.js.
import { h, toast, webUrl, icon } from './dom.js';
import { native, onTv, http, bytes, frame } from './http.js';
import { cues, pick } from './subs.js';
import { chapters } from './chapters.js';
import { fromChapters, mix, online } from './skip.js';
import { androidEngine, language } from './engine.js';
import { canCast, devices, castEngine, showBar, hideBar, stopCast, casting } from './cast.js';
import { deskEngine } from './desk.js';
import { diagnose } from './web-media.js';
import * as store from './store.js';

export const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), tv = onTv, hand = !!native?.load && !onTv; // hand: la app en un móvil Android
const two = n => String(n).padStart(2, '0');
const clock = s => { s = Math.max(0, Math.floor(s || 0)); const m = Math.floor(s / 60) % 60; return s >= 3600 ? `${Math.floor(s / 3600)}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`; };
const hour = t => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
const cycle = (list, v) => list[(list.indexOf(v) + 1) % list.length];
const STEP = 10, SPEEDS = [0.75, 1, 1.25, 1.5, 2], SLEEP = [0, 15, 30, 45, 60, 90];
const FITS = ['Original (con bandas negras)', 'Ampliada (recorta los bordes)', 'Estirada (deforma la imagen)'];

// media: { url, title, heading, episode, logo, overview, key, info, quality, vid (tt…:temporada:episodio, para los saltos), series, subtitles, headers, streams, convert, onclose,
// next: { peek() => { label }, find() => media o null, open(): su página, auto }, onnext(media), carry: { speed, sleep, sleepAt, fit, quiet }, timeup(seguir) }
// Flecha en círculo con el 10 dentro: retroceder, y su reflejo para avanzar.
function ten(ahead) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="ic ten" viewBox="0 0 24 24" aria-hidden="true"><g${ahead ? ' transform="matrix(-1 0 0 1 24 0)"' : ''}><path d="M3.3 14.8A9 9 0 1 0 4 8.700"/><path d="M3 4.900 4 8.700 7.800 7.700"/></g><path d="M8.300 10.400 10 9.300V15.700"/><rect x="12.300" y="9.300" width="3.700" height="6.400" rx="1.850"/></svg>`;
  return t.content.firstChild;
}
export function play(media) {
  if (!webUrl(media.url) && !media.file) return toast('El enlace no es válido.');
  if (document.querySelector('.player')) return;
  const old = document.querySelector('.mini-player'); if (old) { if (old.url === media.url && !media.carry) return old.big(); old.swap(); } // lo que se veía en pequeño deja su sitio
  const past = store.progress(media.key), from = past && !past.done && !past.est ? Math.max(0, past.pos - store.pref('play.back', 0)) : 0, back = document.activeElement, outer = pick(media.subtitles || []), name = media.heading || media.title;
  let url = media.url, version = '', s = { pos: from, dur: 0, audio: [], text: [], buffering: true }, at = Date.now(), closed = false, started = false, waited = 0; // started: ha llegado a arrancar; waited: lo que lleva sin hacerlo
  let mode = '', shown = 0, aim = 0, repeat = 0, sublist = '', speed = 1, fit = 0, sleep = 0, sleepAt = 0, marks = [], sub = null, lag = 0, lines = [];
  ({ speed, sleep, sleepAt, fit } = { speed, sleep, sleepAt, fit, ...media.carry });
  const memory = media.series && media.info?.id; let heard = false, read = false; // audio y subtítulos recordados de la serie
  let ep = null, asked = 0, job = null, busyNext = false, tries = 0, retryAt = 0, up = null, noNext = false, leaving = false; // siguiente episodio
  let cuts = [], outro = null, web = null, looked = false, gone = null; // saltos de resumen e introducción, y comienzo de los créditos
  let upright = false; // en el móvil: girar o no la pantalla
  let live = null, sent = -1, peekAt = 0, peekT = 0; // vista previa moviendo el propio vídeo: dónde estaba y si se reproducía
  const now = () => live ? live.pos : s.pos + (s.playing && !s.buffering ? Math.min(2, (Date.now() - at) / 1000) * speed : 0);

  // ---------- piezas ----------
  const div = (cls, ...k) => h('div', { class: cls }, k);
  const btn = (face, label, fn) => h('button', { class: 'pbtn', tabindex: '-1', 'aria-label': label, title: label, onclick: fn }, face);
  const badges = div('badges'), sheet = div('psheet'), strip = div('pstrip'), aimed = div('paim'), text = div('psub'), wait = div('pwait'), nowAt = h('span', { class: 'pnow' }), kidAt = h('span', { class: 'pkid', hidden: true });
  const fill = h('i', {}), dot = h('b', {}), ghost = h('u', { hidden: true }), ticks = div('pticks');
  const rail = h('div', { class: 'prail', role: 'slider', 'aria-label': 'Posición del vídeo' }, div('pline', fill), ticks, ghost, dot);
  // Volumen del vídeo, aparte del que tenga el aparato. En el iPhone una web solo puede quitar el sonido o ponerlo.
  let vol = Math.max(0, Math.min(100, Number(store.shared('volume', 100)))), quiet = !!media.carry?.quiet;
  const volBtn = h('button', { class: 'pbtn', tabindex: '-1', onclick: () => { if (tv) tuning = !tuning; else if (iOS || getComputedStyle(volBar).position !== 'absolute') hush(); else volBox.classList.toggle('open'); wake(5000); } }, icon('volume'));
  const volIn = h('input', { type: 'range', min: 0, max: 100, step: 5, tabindex: '-1', 'aria-label': 'Volumen', oninput: () => loud(Number(volIn.value)), onchange: () => box.focus({ preventScroll: true }) }), volNum = h('small', {}), volBar = h('span', { class: 'pvbar' }, volIn, volNum);
  const volBox = h('div', { class: 'pvol' }, volBtn, iOS ? null : volBar); let tuning = false, volT = 0; // tuning: en la tele, ajustando el volumen con ◀ ▶
  function drawVol() {
    const off = quiet || vol === 0, say = iOS ? (off ? 'Poner el sonido' : 'Quitar el sonido') : 'Volumen'; volBtn.replaceChildren(icon(off ? 'mute' : 'volume')); volBtn.setAttribute('aria-label', say); volBtn.title = say;
    volIn.value = quiet ? 0 : vol; volIn.style.setProperty('--v', (quiet ? 0 : vol) + '%'); volNum.textContent = (quiet ? 0 : vol) + ' %';
  }
  const setVol = () => { engine.volume?.(quiet ? 0 : vol / 100); drawVol(); };
  function loud(n) { vol = Math.max(0, Math.min(100, n)); quiet = false; store.setShared('volume', vol); setVol(); volBox.classList.add('on'); clearTimeout(volT); volT = setTimeout(() => volBox.classList.remove('on'), 1600); wake(); }
  function hush() { if (vol === 0) return loud(50); quiet = !quiet; setVol(); wake(); }
  const pp = h('button', { class: 'pplay', tabindex: '-1', onclick: () => toggle() }), time = h('span', {}), chap = h('small', { class: 'pchap' }), hint = h('small', { class: 'phint' }), left = h('span', { class: 'pleft' }), ends = h('small', {});
  const skip = h('button', { class: 'skip main', tabindex: '-1', hidden: true, onclick: () => leap() });
  let pick2 = null; // en la tele, el botón elegido con ▲
  const nextBtn = media.next ? btn(icon('skipnext'), 'Siguiente episodio', () => nextNow()) : null, ask = div('pask', skip); if (nextBtn) nextBtn.hidden = true;
  const problem = h('div', { class: 'problem', hidden: true });
  const upIn = h('small', { 'aria-live': 'off' }), upName = h('strong', {}), upKeys = h('small', {}), upBox = h('div', { class: 'upnext', role: 'status', hidden: true }, upIn, upName, tv ? upKeys
    : h('div', { class: 'actions' }, h('button', { class: 'main', tabindex: '-1', onclick: () => nextNow() }, 'Ver ahora'), h('button', { tabindex: '-1', onclick: () => dropNext() }, 'Cancelar')));
  const about = div('pabout', h('small', {}, 'Estás viendo'), webUrl(media.logo) ? h('img', { class: 'logo', src: media.logo, alt: name, onerror: e => e.target.replaceWith(h('strong', {}, name)) }) : h('strong', {}, name),
    media.episode ? h('span', {}, media.episode) : null, media.overview ? h('p', { class: 'plot' }, media.overview) : null);
  // En Safari y en Chrome para Android, el propio navegador sabe mandar el vídeo (AirPlay o Cast).
  const beam = !tv && !canCast() && !media.file && ('webkitShowPlaybackTargetPicker' in HTMLVideoElement.prototype || ('remote' in HTMLVideoElement.prototype && matchMedia('(pointer:coarse)').matches));
  const lessen = h('button', { class: 'pbtn', tabindex: '-1', 'aria-label': 'Ver en pequeño', title: 'Ver en pequeño y seguir en Nemo', onclick: () => shrink() }, icon('pip'));
  const sendTo = !tv && !media.file && (canCast() || beam) ? btn(icon('cast'), 'Ver en otra pantalla', () => elsewhere()) : null;
  const away = h('div', { class: 'away', hidden: true });
  const top = div('ptop', btn(icon('back'), 'Volver', () => close()), div('pnames', h('strong', { class: 'ptitle' }, name), media.episode ? h('span', { class: 'pep' }, media.episode) : null, badges),
    tv || store.kid() || media.file ? null : h('button', { class: 'pout', tabindex: '-1', title: iOS ? 'Abrir en VLC' : 'Abrir en otro reproductor', onclick: () => external() }, icon('out'), iOS ? 'Abrir en VLC' : 'Otro reproductor'), sendTo, tv ? null : lessen, kidAt, nowAt);
  const touch = { less: btn(ten(false), 'Retroceder 10 segundos', () => seek(now() - STEP)), more: btn(ten(true), 'Avanzar 10 segundos', () => seek(now() + STEP)), menu: btn(icon('sliders'), 'Audio y subtítulos', () => panel()), full: tv ? null : btn(icon('expand'), 'Pantalla completa', () => full()) };
  const foot = div('pfoot', about, aimed, strip, rail, div('prow', touch.less, pp, touch.more, nextBtn, volBox, time, chap, hint, left, ends, tv ? lessen : null, touch.menu, touch.full));
  const mplay = h('button', { class: 'round', onclick: () => toggle() }), mline = h('i', {}), grip = h('span', { class: 'mgrip', title: 'Arrastra para cambiar el tamaño' });
  const mbar = div('mbar', div('mline', mline), h('button', { class: 'mname', tabindex: tv ? '-1' : null, title: 'Volver a pantalla completa', onclick: () => grow() }, h('strong', {}, name), media.episode ? h('small', {}, media.episode) : null, tv ? h('small', { class: 'mtip' }, 'OK: pantalla completa  ·  Mantén OK: más') : null), mplay, h('button', { class: 'round', 'aria-label': 'Volver a pantalla completa', title: 'Volver a pantalla completa', onclick: () => grow() }, icon('expand')), h('button', { class: 'round', 'aria-label': 'Cerrar el vídeo', title: 'Cerrar', onclick: () => close() }, icon('close')));
  const box = h('div', { class: 'overlay player' + (native?.load ? ' over' : ''), role: 'dialog', 'aria-label': media.title, tabindex: '-1' }, text, wait, away, div('pshade'), top, foot, ask, upBox, sheet, problem, mbar, grip);
  let mini = !!media.carry?.mini, moved = false, shrunk = 0; if (mini) { box.classList.replace('player', 'mini-player'); box.classList.remove('overlay'); }
  if (!store.pref('play.info', true)) box.classList.add('noinfo'); if (!store.pref('src.tags', true)) badges.hidden = true;
  document.body.append(box); if (!mini) document.documentElement.classList.add('playing');
  // La altura de la barra, para apoyar encima esos botones.
  new ResizeObserver(() => { const r = rail.getBoundingClientRect(); if (r.height) box.style.setProperty('--bar', Math.round(box.getBoundingClientRect().bottom - r.top) + 'px'); }).observe(box);
  const here = () => native?.load ? androidEngine(state) : deskEngine(state, box);
  let screen = media.carry?.cast || null, engine = screen ? castEngine(state, screen, media, media.carry.attached) : here();
  hideBar(); if (!screen && !mini) native?.screen?.(true);

  // ---------- estado ----------
  function state(n) {
    if (closed) return;
    const was = s; s = n; at = Date.now();
    if (n.error && screen) { toast(n.error); return comeHome(was.pos || from); }
    if (n.dur > 0 || (n.playing && !n.buffering)) started = true;
    if (n.error && swap(was, n.error)) return;
    if (n.error) { if (n.error === 'formato') return fail(); close(); return toast('No se ha podido reproducir: ' + String(n.error).replace(/\.$/, '') + '.' + none()); }
    if (n.stopped && screen) { toast('Se ha parado en ' + screen.name + '.'); return close(); }
    if (n.ended && !live) return ended();
    recall();
    if (was.playing && !n.playing && !n.buffering && !live) save();
    if (was.dur !== n.dur) drawTicks();
    // Lo que viene de otro aparato llega en porcentaje: con la duración real se afina el punto.
    if (!was.dur && n.dur && past?.pct && !past.done) { const to = Math.max(0, n.dur * past.pct / 100 - store.pref('play.back', 0)); if (Math.abs(to - from) > 8) seek(to); }
    if (!was.dur && n.dur) wake(4000); // los controles se ven al arrancar, aunque haya tardado
    paint();
  }
  // ---------- si la fuente falla ----------
  // Se pasa sola a otra parecida, por el mismo punto. Si ya se estaba viendo, antes se reintenta la misma: puede ser un corte de un momento.
  const none = () => media.tries > 1 ? ` Se han probado ${media.tries} fuentes.` : '';
  function swap(was, why) {
    if (closed || screen || !media.other || navigator.onLine === false || !store.pref('src.retry', true)) return false;
    const pos = was.pos || from, redo = started && was.dur > 0 && !media.again; if (was.dur > 0 && pos / was.dur > .92) return false;
    const m = redo ? { ...media, again: true } : media.other(why); if (!m) return false;
    if (was.dur > 0) store.saveProgress(media.key, media.info, pos, was.dur);
    m.carry = { speed, sleep, sleepAt, fit, quiet, mini }; close(true); toast(redo ? 'El vídeo se ha cortado. Reintentando…' : 'Esa fuente no funciona. Probando otra…' + (m.quality ? ' ' + m.quality : '')); media.onnext(m); return true;
  }
  const slow = () => { if (started || closed || screen || document.hidden || !problem.hidden) return; waited += 200; if (waited === 35000) swap(s, 'tarda'); };
  // ---------- ver en otra pantalla ----------
  function drawAway() {
    away.hidden = !screen; volBox.hidden = !!screen; box.classList.toggle('faraway', !!screen); if (!screen) return;
    away.replaceChildren(icon('cast'), h('p', {}, 'Viendo en'), h('strong', {}, screen.name), h('button', { tabindex: '-1', onclick: () => comeHome(now()) }, 'Seguir aquí'));
  }
  function elsewhere() {
    if (beam) { const v = engine.video; if (!v || v.src.startsWith('blob:')) return toast('Este vídeo no se puede enviar desde el navegador.'); return v.webkitShowPlaybackTargetPicker ? v.webkitShowPlaybackTargetPicker() : v.remote.prompt().catch(e => { if (e.name === 'NotFoundError') toast('No aparece ningún aparato en la red.'); }); }
    devices(d => { const t = now(), old = screen; screen = d; if (old) engine.destroy(true); else { engine.destroy(); dropEye(); } s = { ...s, playing: false, buffering: true, audio: [], text: [] }; heard = read = true; sub = null; native.screen?.(false); engine = castEngine(state, d, media); engine.load(url, t, media.headers || {}); drawAway(); wake(6000); }, screen ? ['Seguir en el móvil', () => comeHome(now())] : null);
  }
  function comeHome(t) { engine.destroy(); screen = null; s = { ...s, playing: false, buffering: true, audio: [], text: [], error: null }; heard = read = false; native.screen?.(true); engine = here(); engine.load(url, t, media.headers || {}); if (speed !== 1) engine.speed(speed); setVol(); drawAway(); wake(5000); }
  drawAway();
  // ---------- audio y subtítulos de la serie ----------
  const keep = v => { if (memory) store.setTracks(memory, v); };
  const same = (list, want) => list.find(t => t.lang === want.lang && t.label === want.label) || list.find(t => t.lang && t.lang === want.lang);
  // Primero, lo recordado de la serie; si no hay, el idioma elegido en Ajustes.
  const SAME = { spa: 'es', eng: 'en', cat: 'ca', fre: 'fr', fra: 'fr', ger: 'de', deu: 'de', ita: 'it', por: 'pt', jpn: 'ja', kor: 'ko' }, short = l => { const x = String(l || '').toLowerCase().split(/[-_]/)[0]; return SAME[x] || x; };
  function recall() {
    if (heard && read) return;
    const want = { ...(memory ? store.tracks(memory) : {}) }, la = store.pref('lang.audio', ''), lt = store.pref('lang.text', '');
    if (!want.text && lt) want.text = lt === 'off' ? { off: true } : { lang: (s.text.find(t => short(t.lang) === lt && !t.forced) || outer.find(x => short(x.lang) === lt) || {}).lang || lt, outer: !s.text.some(t => short(t.lang) === lt && !t.forced) && outer.some(x => short(x.lang) === lt) };
    if (!heard && s.audio.length) { heard = true; const t = want.audio ? same(s.audio, want.audio) : la && (s.audio.find(x => x.on && short(x.lang) === la) || s.audio.find(x => short(x.lang) === la)); if (t && !t.on) engine.audio(t); }
    if (!read && (s.text.length || (s.dur && (want.text?.outer || now() > from + 3)))) {
      read = true; const w = want.text; if (!w || sub) return;
      if (w.off) { if (s.text.some(t => t.on)) engine.text(null); return; }
      const inner = !w.outer && same(s.text, w), out = outer.find(x => x.lang === w.lang); if (inner) { if (!inner.on) engine.text(inner); } else if (out) outside(out);
    }
  }
  // ---------- saltar resumen e introducción ----------
  function recut() { ({ list: cuts, outro } = mix([fromChapters(marks, s.dur), ...(web || [])])); }
  function look(d) { if (looked || !(d > 60)) return; looked = true; recut(); online(media.vid, d).then(w => { web = w; if (!closed) recut(); }, () => {}); }
  const cutAt = t => cuts.find(x => x !== gone && t >= x.start && t < x.end - 1.5);
  // El salto puede caer un poco antes del final: sin apuntar cuál se ha saltado, el botón volvería a salir.
  function leap() { const k = cutAt(now()); if (!k) return; gone = k; skip.hidden = true; seek(k.end); shown = Date.now() + 1500; }
  // ---------- siguiente episodio ----------
  // El aviso sale a falta de 3 minutos con solo saber qué episodio toca; su fuente se busca aparte, desde un minuto antes y con reintentos.
  function upcoming(t, d) {
    if (!media.next || d <= 60) return false;
    if (!ep && asked < 4 && Date.now() > retryAt) { asked++; retryAt = Date.now() + 20000; media.next.peek().then(x => { ep = x; retryAt = 0; if (!x) asked = 9; }).catch(() => {}); }
    const rest = (d - t) / speed, lead = Math.max(Math.min(180, d / 4), outro > d * .7 ? Math.min(600, d - outro) / speed : 0), last = media.next.auto && rest <= Math.min(30, d / 6);
    if (ep && !noNext && rest < lead + 60 && tries < 5 && Date.now() > retryAt) search();
    const on = !!ep && !noNext && !leaving && !mini && mode === '' && rest <= lead; upBox.hidden = !on; upBox.classList.toggle('calm', !last);
    if (on) { upIn.textContent = media.next.auto ? 'Siguiente episodio en ' + (last ? Math.max(0, Math.ceil(rest)) + ' s' : clock(rest)) : 'Siguiente episodio'; upName.textContent = ep.label; upKeys.textContent = (last ? 'OK' : '▲') + ': ver ahora  ·  Atrás: quitar'; }
    return on;
  }
  function search() {
    if (up || busyNext) return job;
    busyNext = true; tries++;
    return job = media.next.find().catch(() => null).then(m => { up = m; busyNext = false; retryAt = Date.now() + 25000; return m; });
  }
  // Pasa al siguiente. Si no aparece una fuente parecida, abre la página del episodio para elegirla a mano.
  async function nextNow() {
    if (leaving || closed || !ep) return; leaving = true; upBox.hidden = true; engine.pause(); wait.classList.add('on'); if (!up) toast('Buscando el siguiente episodio…');
    const m = up || await Promise.race([search(), new Promise(ok => setTimeout(ok, 25000, null))]);
    if (closed) return; if (m) return goNext(m);
    if (mini) { close(); return toast('No se ha encontrado una fuente para el siguiente episodio.'); }
    if (s.dur) store.saveProgress(media.key, media.info, s.dur, s.dur); close(true); if (screen) stopCast(); native?.screen?.(false); unfull(); toast('Elige una fuente para el siguiente episodio.'); media.next.open();
  }
  function dropNext() { noNext = true; paint(); }
  function goNext(m) {
    if (!m || closed) return; if (s.dur) store.saveProgress(media.key, media.info, s.dur, s.dur);
    m.carry = { speed, sleep, sleepAt, fit, quiet, mini, cast: screen }; close(true); media.onnext(m);
  }
  function ended() {
    if (leaving) return;
    ep && media.next.auto && !noNext && !(sleepAt && Date.now() > sleepAt) ? nextNow() : close();
  }
  // ---------- límite de tiempo del perfil infantil ----------
  let last = Date.now(), spent = 0, warned = false;
  function clockKid() {
    const gone = Math.min(2, (Date.now() - last) / 1000); last = Date.now(); if (!store.kid() || !s.playing || s.buffering || closed) return;
    spent += gone; if (spent > 5) { store.addUse(spent); spent = 0; }
    const rest = store.timeLeft() - spent;
    if (rest < 300 && rest > 240 && !warned) { warned = true; toast('Quedan 5 minutos de vídeo por hoy.'); }
    if (rest <= 0) { engine.pause(); if (!document.querySelector('.pop')) { store.addUse(spent); spent = 0; media.timeup?.(() => { warned = false; engine.play(); }); } }
  }
  // Perfil infantil con límite: lo que le queda hoy, al lado de la hora.
  function showKid() {
    const left = store.kid() ? store.timeLeft() - spent : Infinity; if (kidAt.hidden = left === Infinity) return;
    const m = Math.max(0, Math.ceil(left / 60)), t = (m === 1 ? 'Te queda ' : 'Te quedan ') + [m >= 60 && Math.floor(m / 60) + ' h', (m % 60 || !m) && m % 60 + ' min'].filter(Boolean).join(' ');
    if (kidAt.textContent !== t) kidAt.textContent = t; kidAt.classList.toggle('few', m <= 10);
  }
  const save = () => { if (s.dur) store.saveProgress(media.key, media.info, now(), s.dur); };
  const chapter = t => marks.filter(m => m.t <= t + .5).pop();
  function badge() {
    const q = (media.quality || '').split(' · ').filter(Boolean), a = s.audio.find(x => x.on), hdr = s.hdr || q.find(x => /Vision|HDR/.test(x));
    const all = [s.res || q.find(x => /^(4K|\d+p|SD)$/.test(x)), hdr, s.codec !== hdr && s.codec, a?.detail.split(' · ').find(x => /Dolby|DTS/.test(x)), a ? language(a.lang) : q.find(x => /Castellano|Latino|VOSE/.test(x))].filter(Boolean), k = all.join('|');
    if (badges.dataset.k !== k) { badges.dataset.k = k; badges.replaceChildren(...all.map(x => h('span', {}, x))); }
  }
  function paint() {
    const t = now(), d = s.dur, pct = d ? Math.min(100, t / d * 100) + '%' : '0%', scrubbing = mode === 'scrub', aimAt = scrubbing ? aim : t;
    fill.style.width = dot.style.left = pct; ghost.hidden = !scrubbing; ghost.style.left = (d ? aim / d * 100 : 0) + '%';
    rail.setAttribute('aria-valuenow', Math.round(aimAt)); rail.setAttribute('aria-valuemax', Math.round(d)); rail.setAttribute('aria-valuetext', clock(aimAt));
    time.textContent = clock(t); chap.textContent = chapter(aimAt)?.name || ''; left.textContent = d ? '-' + clock(d - t) : ''; ends.textContent = d ? 'Termina a las ' + hour(Date.now() + (d - t) / speed * 1000) : ''; nowAt.textContent = hour(Date.now()); showKid();
    if (pp.dataset.on !== String(!!(live?.on ?? s.playing))) { const on = !!(live?.on ?? s.playing); pp.dataset.on = on; pp.replaceChildren(icon(on ? 'pause' : 'play')); pp.setAttribute('aria-label', on ? 'Pausar' : 'Reproducir'); }
    wait.classList.toggle('on', !!s.buffering || leaving);
    box.classList.toggle('paused', !s.playing && !s.buffering && !!d && !live); box.classList.toggle('show', mode !== '' || !s.playing || !!screen || Date.now() < shown); box.classList.toggle('scrub', scrubbing); box.classList.toggle('menuing', mode === 'panel');
    hint.textContent = scrubbing ? 'OK para ir aquí' : iOS || hand || (!tv && finger()) ? '' : tuning ? '◀ ▶ volumen  ·  OK listo' : pick2 ? pick2.getAttribute('aria-label') : tv ? '◀ ▶ buscar  ·  ' + (store.pref('play.down', false) ? '▲ botones  ·  ▼ audio y subtítulos' : '▲ ▼ botones') : '◀ ▶ buscar  ·  ▼ audio y subtítulos  ·  F pantalla completa';
    if (mini) { mline.style.width = pct; if (mplay.dataset.on !== String(!!s.playing)) { mplay.dataset.on = !!s.playing; mplay.replaceChildren(icon(s.playing ? 'pause' : 'play')); mplay.setAttribute('aria-label', s.playing ? 'Pausar' : 'Reproducir'); } }
    look(d); if (gone && (t < gone.start - 2 || t > gone.end + 30)) gone = null; const soon = upcoming(t, d), k = cutAt(t); skip.hidden = !k || mode !== '' || soon || leaving; if (k) { const say = (tv ? 'OK: ' : '') + k.label; if (skip.textContent !== say) skip.textContent = say; }
    if (nextBtn) { nextBtn.hidden = !ep || leaving; nextBtn.title = ep ? 'Siguiente: ' + ep.label : ''; }
    if (pick2 && (pick2.hidden || !box.classList.contains('show') || mode !== '')) pick2 = null; if (pick2 !== volBtn) tuning = false;
    if (tv) { for (const b of picks()) b.classList.toggle('picked', b === pick2); volBox.classList.toggle('open', pick2 === volBtn); volBox.classList.toggle('tuning', tuning); }
    const shown2 = !upBox.hidden ? upBox : !skip.hidden ? ask : null; box.classList.toggle('asking', !!shown2); box.classList.toggle('voling', !tv && volBox.classList.contains('open')); if (shown2) box.style.setProperty('--ask', shown2.offsetHeight + 'px');
    const say = sub ? lines.filter(c => t - lag >= c.a && t - lag < c.b).map(c => c.s).join('\n') : engine.say?.(t) || ''; if (text.textContent !== say) text.textContent = say;
    badge();
    if (sleepAt && Date.now() > sleepAt) { sleep = sleepAt = 0; engine.pause(); toast('Temporizador: vídeo en pausa.'); }
  }
  const wake = (ms = 4000) => { shown = Date.now() + ms; paint(); };
  function toggle() { s.playing ? engine.pause() : engine.play(); wake(); }
  function seek(t) { t = Math.max(0, Math.min(t, (s.dur || 1e9) - 1)); engine.seek(t); s = { ...s, pos: t }; at = Date.now(); wake(); }
  function drawTicks() { ticks.replaceChildren(...(s.dur ? marks.filter(m => m.t > 1 && m.t < s.dur).map(m => h('i', { style: `left:${m.t / s.dur * 100}%` })) : [])); }

  // ---------- buscar con miniaturas ----------
  const pics = new Map(); let eye = null, busy = false, want = null;
  const canShow = () => store.pref('play.thumbs', true) && !/\.m3u8(\?|$)/i.test(url) && !screen && !(native?.load && s.w > 1920); // en 4K la tele necesita el decodificador entero para el vídeo
  async function photos(t) {
    want = t; if (busy) return; busy = true;
    while (want != null && !closed && mode === 'scrub') {
      const x = want; want = null;
      for (const y of [x, x + STEP, x - STEP]) {
        if (want != null || closed) break;
        if (y < 0 || y > s.dur || pics.has(y)) continue;
        pics.set(y, await shoot(y).catch(() => null)); drawStrip();
      }
    }
    busy = false;
  }
  async function shoot(t) {
    if (native?.frame && (!media.file || media.local)) return 'data:image/jpeg;base64,' + await frame(url, t, media.headers);
    const until = (ev, ms, start) => new Promise((ok, ko) => { eye.addEventListener(ev, ok, { once: true }); eye.addEventListener('error', ko, { once: true }); setTimeout(ko, ms); start?.(); });
    if (!eye) { eye = h('video', { muted: true, playsinline: true, preload: 'auto' }); eye.muted = true; await until('loadeddata', 8000, () => { eye.src = url; }); }
    await until('seeked', 6000, () => { eye.currentTime = Math.min(t, s.dur - .5); });
    const c = h('canvas', { width: 320, height: Math.round(320 * eye.videoHeight / eye.videoWidth) || 180 }); c.getContext('2d').drawImage(eye, 0, 0, c.width, c.height); return c;
  }
  function dropEye() { if (eye) { eye.removeAttribute('src'); eye.load(); eye = null; } pics.clear(); }
  function drawStrip() {
    if (mode !== 'scrub') return;
    const mid = Math.round(aim / STEP) * STEP;
    strip.replaceChildren(...[-2, -1, 0, 1, 2].map(i => {
      const t = mid + i * STEP, ok = t >= 0 && t < s.dur, p = pics.get(t);
      return h('div', { class: 'shot' + (i ? '' : ' here') + (ok ? '' : ' off'), onclick: () => { if (ok) { aim = t; commit(); } } }, typeof p === 'string' ? h('img', { src: p, alt: '' }) : p || h('span', {}, ok ? clock(t) : ''));
    }));
    aimed.textContent = clock(aim);
  }
  let idle;
  function scrub(d) {
    if (!s.dur) return;
    if (mode !== 'scrub') { mode = 'scrub'; aim = now(); if (canPeek()) { live = { pos: aim, on: s.playing }; sent = -1; } box.classList.toggle('live', !!live); }
    aim = Math.max(0, Math.min(s.dur - 1, aim + d)); drawStrip(); paint(); if (live) peek(); else if (canShow()) photos(Math.round(aim / STEP) * STEP);
    clearTimeout(idle); idle = setTimeout(() => { if (mode === 'scrub') unscrub(); }, 9000);
  }
  // En la tele se ve el propio vídeo en el punto elegido: abrirlo dos veces a la vez no siempre se puede, y menos en 4K.
  const canPeek = () => tv && !!engine.peek && store.pref('play.thumbs', true) && !screen;
  function peek() {
    clearTimeout(peekT); const ago = Date.now() - peekAt;
    peekT = setTimeout(() => { if (!live || mode !== 'scrub' || closed || Math.abs(sent - aim) < .5) return; if (s.buffering && Date.now() - peekAt < 1500) return peek(); peekAt = Date.now(); sent = aim; engine.peek(aim); }, s.buffering && ago < 1500 ? 120 : Math.max(0, 220 - ago));
  }
  function settle(t) { const was = live; live = null; clearTimeout(peekT); box.classList.remove('live'); if (was && t === undefined && sent < 0) { if (was.on) engine.play(); return; } seek(t ?? was.pos); if (was?.on) engine.play(); }
  function unscrub() { mode = ''; clearTimeout(idle); if (live) settle(); wake(1500); }
  function commit() { mode = ''; clearTimeout(idle); settle(aim); }
  const point = e => { const r = rail.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * s.dur; };
  rail.addEventListener('pointerdown', e => { if (!s.dur) return; rail.setPointerCapture(e.pointerId); mode = 'scrub'; aim = point(e); scrub(0); });
  rail.addEventListener('pointermove', e => { if (rail.hasPointerCapture(e.pointerId)) { aim = point(e); scrub(0); } });
  rail.addEventListener('pointerup', () => { if (mode === 'scrub') commit(); });

  // ---------- panel de audio, subtítulos y reproducción ----------
  const row = (id, label, detail, on, fn) => h('button', { class: 'pitem', 'aria-pressed': on ? 'true' : 'false', 'data-id': id, onclick: fn }, on ? icon('check') : h('i', {}), h('span', {}, h('strong', {}, label), detail ? h('small', {}, detail) : null));
  const again = ms => setTimeout(() => { if (mode === 'panel') panel(); }, ms);
  async function outside(x) {
    sub = x; lines = []; engine.text(null); if (mode === 'panel') panel();
    try { const l = cues((await http(x.url)).text); if (sub === x) { if (!l.length) throw 0; lines = l; } } catch { if (sub === x) { sub = null; toast('Esos subtítulos no se han podido cargar.'); if (mode === 'panel') panel(); } }
  }
  async function convert() {
    const v = cycle(['', ...media.streams.map(x => x.id)], version);
    try { const u = v ? await media.convert(v) : media.url; if (closed) return; version = v; url = u; dropEye(); problem.hidden = true; engine.load(u, now(), media.headers || {}); if (mode === 'panel') panel(); } catch (e) { toast(e.message); }
  }
  function playback() {
    if (sublist === 'chapters') return [row('up', '‹ Volver', '', false, () => { sublist = ''; panel(); }), marks.map((m, i) => row('c' + i, m.name, clock(m.t), chapter(now()) === m, () => { seek(m.t); shut(); }))];
    return [
      marks.length ? row('chapters', 'Capítulos ›', chapter(now())?.name || marks.length + ' capítulos', false, () => { sublist = 'chapters'; panel(); }) : null,
      media.streams?.length && media.convert ? row('version', 'Versión', version ? media.streams.find(x => x.id === version)?.name || version : 'Original', false, convert) : null,
      row('speed', 'Velocidad', String(speed).replace('.', ',') + 'x', false, () => { speed = cycle(SPEEDS, speed); engine.speed(speed); panel(); }),
      row('sleep', 'Temporizador', sleep ? 'Se pausa a las ' + hour(sleepAt) : 'Desactivado', false, () => { sleep = cycle(SLEEP, sleep); sleepAt = sleep ? Date.now() + sleep * 60000 : 0; panel(); }),
      row('fit', 'Formato de imagen', FITS[fit], false, () => { fit = (fit + 1) % 3; engine.fit(fit); panel(); }),
      media.series ? row('jump', 'Avanzar 1:25', 'Para una introducción sin marcar', false, () => { seek(now() + 85); shut(); }) : null,
      tv || store.kid() || media.file ? null : row('ext', iOS ? 'Abrir en VLC' : 'Abrir en otro reproductor', '', false, external),
      native || store.kid() ? null : row('probe', 'Probar compatibilidad', 'Si Nemo puede leer este vídeo aquí, y por qué no', false, check),
      !tv && !store.kid() && navigator.clipboard ? row('copy', 'Copiar enlace', '', false, copy) : null];
  }
  function panel() {
    const held = sheet.contains(document.activeElement) ? document.activeElement.dataset.id : null; mode = 'panel';
    const col = (label, ...k) => h('section', {}, h('h2', {}, label), h('div', { class: 'plist' }, k));
    sheet.replaceChildren(h('div', { class: 'pcols' },
      col('Audio', s.audio.length ? s.audio.map((t, i) => row('a' + i, t.name, t.detail, t.on, () => { engine.audio(t); keep({ audio: { lang: t.lang, label: t.label } }); again(700); })) : row('a0', 'Pista única', engine.why?.() || '', true, () => {})),
      col('Subtítulos', row('off', 'Desactivados', '', !sub && !s.text.some(t => t.on), () => { sub = null; engine.text(null); keep({ text: { off: true } }); panel(); again(500); }),
        sub ? row('lag', 'Sincronizar', `${lag > 0 ? '+' : ''}${lag.toFixed(1).replace('.', ',')} s  ·  ${tv ? '◀ ▶ ajustar  ·  OK a cero' : 'flechas para ajustar'}`, false, () => { lag = 0; panel(); }) : null,
        s.text.map((t, i) => row('t' + i, t.name, t.detail, !sub && t.on, () => { sub = null; engine.text(t); keep({ text: { lang: t.lang, label: t.label } }); again(500); })),
        outer.map((x, i) => row('o' + i, language(x.lang) || 'Subtítulos ' + (i + 1), 'De tus addons', sub === x, () => { keep({ text: { outer: true, lang: x.lang } }); outside(x); }))),
      col('Reproducción', playback())), tv ? h('p', { class: 'pback' }, 'Atrás para volver al vídeo') : h('button', { class: 'pback', tabindex: '-1', onclick: shut }, 'Volver al vídeo'));
    paint(); const items = [...sheet.querySelectorAll('.pitem')], to = items.find(b => b.dataset.id === held) || (sublist && items.find(b => b.dataset.id === 'up')) || items.find(b => b.ariaPressed === 'true' || b.getAttribute('aria-pressed') === 'true') || items[0];
    to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' });
  }
  function shut() { mode = ''; sublist = ''; sheet.replaceChildren(); box.focus({ preventScroll: true }); wake(); }
  function inPanel(k) {
    const cur = document.activeElement, cols = [...sheet.querySelectorAll('.plist')], c = cols.findIndex(x => x.contains(cur)); if (c < 0) return;
    if (k === 'ArrowUp' || k === 'ArrowDown') { const all = [...cols[c].children]; all[all.indexOf(cur) + (k === 'ArrowDown' ? 1 : -1)]?.focus({ preventScroll: true }); }
    else {
      const d = k === 'ArrowRight' ? 1 : -1; if (cur.dataset.id === 'lag') { lag = Math.round((lag + d * .5) * 10) / 10; return panel(); }
      const y = cur.getBoundingClientRect().top, far = x => Math.abs(x.getBoundingClientRect().top - y); if (cols[c + d]) [...cols[c + d].children].sort((a, b) => far(a) - far(b))[0]?.focus({ preventScroll: true });
    }
    document.activeElement.scrollIntoView({ block: 'nearest' });
  }

  // ---------- mando, teclado y ratón ----------
  function picks() { return [touch.less, pp, touch.more, nextBtn, screen ? null : volBtn, screen ? null : lessen, touch.menu].filter(Boolean); }
  function keys(e) {
    if (mini) return tv || (e.key !== 'i' && e.key !== 'I') || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.overlay') || e.target.matches?.('input,select,textarea') ? undefined : grow();
    const k = e.key; if (e.ctrlKey || e.metaKey || e.altKey || [...document.querySelectorAll('.overlay')].pop() !== box) return; // con un menú encima, las teclas son suyas
    e.stopPropagation();
    if (!problem.hidden) { if (k === 'Escape') close(); return; }
    if (mode === 'panel') { if (k.startsWith('Arrow')) { e.preventDefault(); inPanel(k); } else if (k === 'Escape') { e.preventDefault(); goBack(); } return; }
    repeat = e.repeat ? repeat + 1 : 0; const step = STEP * (repeat > 25 ? 12 : repeat > 10 ? 3 : 1);
    const side = k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0, tops = tv ? picks().filter(b => !b.hidden) : [];
    if (tuning && side) loud((quiet ? 0 : vol) + side * 5);
    else if (pick2 && (k === 'ArrowDown' || k === 'ArrowUp')) { tuning = false; pick2 = null; wake(); } // de vuelta a la barra de tiempo
    else if (pick2 && side) { tuning = false; pick2 = tops[tops.indexOf(pick2) + side] || pick2; wake(6000); }
    else if (pick2 && k === 'Enter') { if (!e.repeat) { pick2.click(); if (mode === '') wake(6000); } }
    else if (tv && mode === '' && (k === 'ArrowUp' ? upBox.hidden : k === 'ArrowDown' && !store.pref('play.down', false))) { shown = Date.now() + 6000; box.classList.add('show'); pick2 = pp; wake(6000); } // ▲ y ▼ llevan a los botones
    else if (k === 'ArrowLeft' || k === 'ArrowRight') scrub(k === 'ArrowRight' ? step : -step);
    else if (k === 'ArrowDown') tv && mode === 'scrub' ? wake() : panel();
    else if (k === 'ArrowUp') upBox.hidden ? wake() : nextNow();
    else if (k === 'Enter' || k === ' ') { if (!e.repeat) mode === 'scrub' ? commit() : !upBox.hidden && !upBox.classList.contains('calm') && k === 'Enter' ? nextNow() : !skip.hidden && s.playing && k === 'Enter' ? leap() : toggle(); }
    else if (k === 'f' || k === 'F') full();
    else if (!tv && (k === 'i' || k === 'I')) shrink();
    else if (!tv && !screen && (k === 'm' || k === 'M')) { if (!e.repeat) hush(); }
    else if (!tv && !screen && !iOS && (k === '+' || k === '-')) loud((quiet ? 0 : vol) + (k === '+' ? 5 : -5));
    else if (k === 'Escape') goBack();
    else return;
    e.preventDefault();
  }
  function goBack() {
    if (mode === 'panel') { if (!sublist) return shut(); sublist = ''; return panel(); }
    if (tuning) { tuning = false; return paint(); } if (pick2) { pick2 = null; return paint(); }
    if (mode === 'scrub') return unscrub();
    if (!upBox.hidden) return dropNext();
    close();
  }
  // ---------- en pequeño, para seguir por Nemo ----------
  // El vídeo no se vuelve a abrir: es la misma caja, puesta en una esquina. En Android la imagen es del sistema, así que hay que decirle dónde va.
  let corner = tv ? 'br' : store.shared('mini.at', 'br'), wide = Number(store.shared('mini.w', 0)) || 0, sentAt = '';
  const limits = () => { const most = Math.min(innerWidth - 24, (innerHeight - 190) * 16 / 9, 1100), least = Math.min(200, most); return [least, Math.max(least, most)]; };
  function place() {
    if (!mini || closed) return; const [a, b] = limits(); box.style.setProperty('--mw', Math.round(Math.max(a, Math.min(b, wide || (tv ? innerWidth * .27 : innerWidth < 600 ? innerWidth * .6 : 380)))) + 'px'); box.dataset.c = corner; box.classList.toggle('tiny', box.offsetWidth < 270); seat();
  }
  // Con una ventana de Nemo abierta encima, la imagen de Android se esconde detrás para no taparla.
  function seat() {
    if (!native?.mini || closed) return; if (!mini) { sentAt = ''; return native.mini(0, 0, 0, 0, false); }
    const r = box.getBoundingClientRect(), y = r.top + parseFloat(getComputedStyle(box).paddingTop), at = [r.left / innerWidth, y / innerHeight, r.width / innerWidth, r.width * .5625 / innerHeight].map(x => Math.round(x * 1e4) / 1e4), over = !document.querySelector('.overlay'), k = at + '|' + over;
    if (k !== sentAt) { sentAt = k; native.mini(...at, over); }
  }
  const told = () => dispatchEvent(new CustomEvent('nemo:mini', { detail: mini && !closed ? box : null }));
  function shrink() {
    if (mini || closed) return; if (screen || !problem.hidden) return close(); // en otra pantalla ya queda su barra abajo
    if (live) settle(); mode = ''; sublist = ''; pick2 = null; tuning = false; clearTimeout(idle); sheet.replaceChildren(); volBox.classList.remove('open'); unfull(); save(); upright = false;
    mini = true; shrunk = Date.now(); box.fresh = true; box.classList.replace('player', 'mini-player'); box.classList.remove('overlay'); box.setAttribute('role', 'region'); document.documentElement.classList.remove('playing'); native?.screen?.(false);
    place(); paint(); if (back?.isConnected) back.focus({ preventScroll: true }); told();
  }
  function grow() {
    if (!mini || closed) return; mini = false; box.classList.replace('mini-player', 'player'); box.classList.add('overlay'); box.setAttribute('role', 'dialog'); box.style.transform = ''; document.documentElement.classList.add('playing');
    native?.screen?.(true); seat(); told(); box.focus({ preventScroll: true }); wake(4000);
  }
  // Arrastrar la mueve y se queda en la esquina más cercana; desde la punta se cambia el tamaño.
  let hold = null;
  if (!tv) {
    box.addEventListener('pointerdown', e => { moved = false; if (!mini || e.button) return; const size = on2(e, '.mgrip'); if (!size && on2(e, '.round')) return; hold = { id: e.pointerId, x: e.clientX, y: e.clientY, size, w: box.offsetWidth }; if (size) { box.setPointerCapture(e.pointerId); e.preventDefault(); } });
    box.addEventListener('pointermove', e => {
      if (!hold || hold.id !== e.pointerId) return; const dx = e.clientX - hold.x, dy = e.clientY - hold.y; if (!moved && Math.hypot(dx, dy) < 7) return; if (!moved) { moved = true; box.setPointerCapture(e.pointerId); box.classList.add('held'); }
      if (hold.size) { const x = corner[1] === 'r' ? -dx : dx, y = (corner[0] === 'b' ? -dy : dy) * 16 / 9, [a, b] = limits(); wide = Math.max(a, Math.min(b, hold.w + (Math.abs(x) > Math.abs(y) ? x : y))); place(); }
      else { box.style.transform = `translate(${dx}px,${dy}px)`; seat(); }
    });
    const drop = e => {
      if (!hold || hold.id !== e.pointerId) return; const was = hold; hold = null; box.classList.remove('held'); if (!moved) return;
      if (was.size) store.setShared('mini.w', Math.round(wide)); else { const r = box.getBoundingClientRect(); corner = (r.top + r.height / 2 < innerHeight / 2 ? 't' : 'b') + (r.left + r.width / 2 < innerWidth / 2 ? 'l' : 'r'); store.setShared('mini.at', corner); box.style.transform = ''; place(); }
    };
    box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
    box.addEventListener('click', e => { if (mini && moved) { moved = false; e.stopPropagation(); e.preventDefault(); } }, true);
  }
  const resized = () => { place(); if (native?.mini) setTimeout(() => { sentAt = ''; place(); }, 700); }, // al girar el móvil, Android puede tardar en saber su tamaño nuevo
     watch = native?.mini ? new MutationObserver(seat) : null; addEventListener('resize', resized); watch?.observe(document.body, { childList: true });
  box.big = grow; box.url = media.url; box.swap = () => { save(); close(true); };
  box.size = by => { const [a, b] = limits(); wide = Math.max(a, Math.min(b, box.offsetWidth * by)); store.setShared('mini.w', Math.round(wide)); place(); };
  function full() { if (tv) return; if (hand) { upright = !upright; return native.screen(!upright); } const e = document.documentElement, ask = e.requestFullscreen || e.webkitRequestFullscreen; if (!ask) return engine.video?.webkitEnterFullscreen?.(); if (document.fullscreenElement || document.webkitFullscreenElement) return unfull(); try { ask.call(e)?.catch?.(() => {}); } catch { /* no deja */ } } // el iPad sí deja con los controles de Nemo; el iPhone, solo el vídeo
  function unfull() { if (document.fullscreenElement || document.webkitFullscreenElement) try { (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {}); } catch { /* ya está */ } }
  const finger = () => matchMedia('(pointer:coarse)').matches; let lastTap = 0, spun = 0;
  box.addEventListener('pointermove', e => { if (!mini && e.pointerType === 'mouse' && mode === '') wake(2500); });
  // Por el camino del toque y no por su destino: el icono pulsado puede haberse cambiado ya por otro.
  const on2 = (e, what) => e.composedPath().some(x => x.matches?.(what));
  box.addEventListener('click', e => {
    if (mini) { if (Date.now() - shrunk > 600 && !on2(e, 'button,.mgrip')) grow(); return; }
    if (tv || mode === 'panel' || on2(e, 'button,.prail,.pvol,.shot,.problem,.upnext')) return; volBox.classList.remove('open');
    if (!finger()) return toggle();
    if (Date.now() - lastTap < 300) seek(now() + (e.clientX > innerWidth / 2 ? STEP : -STEP)); else if (Date.now() < shown) { shown = 0; paint(); } else wake();
    lastTap = Date.now();
  });
  if (!tv && !iOS) box.addEventListener('wheel', e => { if (!mini && mode === '' && !screen && !e.ctrlKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); if (Date.now() - spun < 40) return; spun = Date.now(); loud((quiet ? 0 : vol) + (e.deltaY < 0 ? 5 : -5)); } }, { passive: false });
  box.addEventListener('dblclick', e => { if (!mini && !finger() && !on2(e, 'button,.prail,.pvol')) full(); });
  document.addEventListener('keydown', keys, true);
  globalThis.__media = a => ({ toggle, play: engine.play, pause: engine.pause, next: () => mini ? seek(now() + 30) : scrub(30), prev: () => mini ? seek(now() - 30) : scrub(-30) }[a]?.());

  // ---------- otros reproductores, errores y cierre ----------
  const external = () => { engine.pause(); return openOut(url, media.title); };
  function copy() { navigator.clipboard.writeText(url).then(() => toast('Enlace copiado.'), () => toast('No se ha podido copiar.')); }
  // Prueba para saber si este vídeo se podría ver aquí sin otro reproductor.
  async function check() {
    engine.pause(); mode = ''; sheet.replaceChildren(); paint();
    problem.replaceChildren(h('h2', {}, 'Probando este vídeo…'), h('p', {}, 'Tarda unos segundos.')); problem.hidden = false;
    const r = await diagnose(url).catch(() => ({ lines: [[false, 'La prueba no ha podido terminar.']], good: false })); if (closed) return;
    const text = [r.good ? 'Resultado: SÍ se puede' : 'Resultado: NO se puede', ...r.lines.map(([ok, t]) => (ok ? '✓ ' : '✗ ') + t)].join('\n');
    problem.replaceChildren(h('h2', {}, r.good ? 'Este vídeo se puede ver aquí con sonido' : 'Este vídeo no se puede leer aquí'), h('ul', { class: 'probe' }, r.lines.map(([ok, t]) => h('li', { class: ok ? 'yes' : 'no' }, t))),
      h('div', { class: 'actions' }, navigator.clipboard ? h('button', { class: 'main', onclick: () => navigator.clipboard.writeText(text).then(() => toast('Resultado copiado.'), () => toast('No se ha podido copiar.')) }, 'Copiar resultado') : null, h('button', { onclick: external }, iOS ? 'Abrir en VLC' : 'Abrir en otro reproductor'), h('button', { onclick: () => close() }, 'Cerrar')));
    problem.querySelector('button').focus();
  }
  function fail() {
    if (!problem.hidden) return; if (mini) { close(); return toast('No se ha podido abrir el vídeo.' + none()); }
    if (native?.load) { close(); return toast('Este aparato no admite el formato del vídeo.' + none()); }
    const more = media.streams?.length && media.convert; mode = ''; sheet.replaceChildren(); paint();
    problem.replaceChildren(h('h2', {}, native?.media ? 'No se ha podido abrir este vídeo' : 'Este navegador no puede con el vídeo'), h('p', {}, media.file ? 'El archivo está dañado, o su imagen lleva un formato que no se puede leer aquí.' + (native?.media ? '' : ' Pruébalo en la app de Nemo para PC o Mac.') : native?.media ? 'El enlace no responde o el archivo está dañado. Prueba otra fuente.' : 'El navegador no entiende el formato, o el servidor no deja que una web lea el archivo. ' + (more ? 'Prueba otra versión o ábrelo en VLC.' : 'Ábrelo en la app de Nemo para PC, Mac o tele, o en VLC.'), none()),
      h('div', { class: 'actions' }, store.kid() || media.file ? null : h('button', { class: 'main', onclick: external }, iOS ? 'Abrir en VLC' : 'Abrir en otro reproductor'), more ? h('button', { onclick: convert }, 'Probar otra versión') : null, native?.media || store.kid() || media.file ? null : h('button', { onclick: check }, 'Probar compatibilidad'), navigator.clipboard && !store.kid() && !media.file ? h('button', { onclick: copy }, 'Copiar enlace') : null, h('button', { onclick: () => close() }, 'Cerrar')));
    problem.hidden = false; problem.querySelector('button').focus();
  }
  function close(moving) {
    if (closed) return;
    if (!moving) save(); if (spent) store.addUse(spent); closed = true; clearInterval(tick); clearInterval(saver); clearTimeout(idle); document.removeEventListener('keydown', keys, true); removeEventListener('pagehide', save); globalThis.__media = null; removeEventListener('resize', resized); watch?.disconnect();
    document.querySelector('.castpop')?.back(); const stay = screen && !s.ended && !s.error && !s.stopped && !store.kid(); engine.destroy(!!screen && (moving || stay)); dropEye(); if (!moving) native?.screen?.(false);
    if (!moving && stay) showBar(x => play({ ...x.media, carry: { speed, sleep: 0, sleepAt: 0, fit, cast: x.device, attached: true } }));
    if (!moving) unfull();
    if (!mini) document.documentElement.classList.remove('playing'); box.remove(); if (!mini) back?.focus?.({ preventScroll: true }); told(); if (!moving) media.onclose?.();
    if (!moving && s.dur && (s.ended || now() / s.dur > .92) && media.info?.id) dispatchEvent(new CustomEvent('nemo:seen', { detail: media.info }));
  }
  box.close = close; box.back = goBack;
  box.remote = { state: () => ({ ...s, pos: now() }), cmd: (n, a, b) => { if (n === 'audio' || n === 'text') { const t = s[n].find(x => x.g === a && x.t === b) || null; n === 'text' && t && (sub = null); engine[n](t); } else if (n === 'seek') seek(a); else if (n === 'stop') close(); else if (n === 'play' || n === 'pause') { engine[n](); wake(); } else if (n === 'speed') { speed = a; engine.speed(a); } } };
  // Chrome dice cuánto audio ha descodificado: si es cero, el formato del sonido no es compatible.
  let mute = native?.load ? 1 : 0; const deaf = () => { const v = engine.video; if (mute || !v || !s.playing || now() < from + 6 || !(v.webkitVideoDecodedByteCount > 0)) return; mute = 1; if (v.webkitAudioDecodedByteCount === 0) toast('Sin sonido. ' + (engine.why?.() || 'El audio de este vídeo no es compatible aquí.') + ' Prueba otra fuente' + (store.kid() ? '.' : ' o la app de Nemo.')); };
  const tick = setInterval(() => { deaf(); slow(); clockKid(); if (!closed) paint(); }, 200), saver = setInterval(save, 10000); addEventListener('pagehide', save);
  box.focus({ preventScroll: true }); engine.load(url, from, media.headers || {}); if (speed !== 1) engine.speed(speed); if (fit) engine.fit(fit); setVol(); wake(5000); if (mini) { place(); told(); }
  if (!/\.(mp4|m3u8|webm)(\?|$)/i.test(url)) chapters((a, n) => bytes(url, a, n, media.headers)).then(c => { if (!closed) { marks = c; drawTicks(); if (looked) recut(); } }, () => {});
}
// En el reproductor que tenga el aparato: VLC en el iPhone, y en un ordenador sin la app, una lista que se abre con doble clic.
export async function openOut(url, title) {
  if (native?.open) { if (await native.open(url, title)) toast('No hay otro reproductor instalado. Prueba con VLC.'); return; }
  if (iOS) return location.assign('vlc-x-callback://x-callback-url/stream?url=' + encodeURIComponent(url));
  const u = URL.createObjectURL(new Blob([`#EXTM3U\n#EXTINF:-1,${String(title).replace(/[\r\n]/g, ' ')}\n${url}\n`], { type: 'audio/x-mpegurl' }));
  h('a', { href: u, download: 'nemo.m3u' }).click(); setTimeout(() => URL.revokeObjectURL(u), 1e4);
}
// Para verlo sin conexión en el iPhone: VLC lo descarga y lo guarda él. Una web no puede guardar los archivos de AllDebrid.
export const saveInVlc = (url, name) => location.assign('vlc-x-callback://x-callback-url/download?url=' + encodeURIComponent(url) + '&filename=' + encodeURIComponent(String(name).replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 180)));
// Al cambiar de página, lo que se ve en pequeño sigue; con all se cierra también.
export const closePlayer = all => { const o = document.querySelector(all ? '.player,.mini-player' : '.player'); o?.close(); return !!o; };
export const backPlayer = () => { const o = document.querySelector('.player'); o?.back(); return !!o; };
