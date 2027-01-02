// Progreso y lista en localStorage. Claves y addons (su URL puede llevar claves) van cifrados
// con AES-GCM y una llave no exportable guardada en IndexedDB.
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

let secrets = { tmdb: '', alldebrid: '', addons: [], trakt: null };
let cryptoKey = null;
export const encrypted = () => !!cryptoKey;

function idb(mode, fn) {
  return new Promise((ok, ko) => {
    const o = indexedDB.open('nemo', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('k');
    o.onerror = () => ko(o.error);
    o.onsuccess = () => { const r = fn(o.result.transaction('k', mode).objectStore('k')); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); };
  });
}
const b64 = b => btoa(Array.from(new Uint8Array(b), c => String.fromCharCode(c)).join(''));
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function openVault() {
  const saved = read('nemo.vault', null);
  if (globalThis.crypto?.subtle && globalThis.indexedDB) {
    try {
      cryptoKey = await idb('readonly', s => s.get('key'));
      if (!cryptoKey) {
        cryptoKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        await idb('readwrite', s => s.put(cryptoKey, 'key'));
      }
    } catch { cryptoKey = null; }
  }
  try {
    if (saved?.plain) { secrets = { ...secrets, ...saved.plain }; if (cryptoKey) await flush(); }
    else if (saved && cryptoKey) {
      const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(saved.iv) }, cryptoKey, un64(saved.data));
      secrets = { ...secrets, ...JSON.parse(new TextDecoder().decode(raw)) };
    }
  } catch { /* llave perdida: hay que volver a conectar */ }
}
async function flush() {
  if (!cryptoKey) return write('nemo.vault', { plain: secrets });
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, new TextEncoder().encode(JSON.stringify(secrets)));
  return write('nemo.vault', { iv: b64(iv), data: b64(data) });
}
export const secret = k => secrets[k];
export const setSecret = (k, v) => { secrets[k] = v; return flush(); };

// ---------- perfiles ----------
// Cada perfil guarda lo suyo con su id al final. El primero no lleva id: conserva lo que ya había antes de haber perfiles.
// Las cuentas y los addons son comunes a todos.
let me = '';
const own = (n, id = me) => 'nemo.' + n + (id ? '.' + id : '');
export const profiles = () => { const l = read('nemo.profiles', null); return Array.isArray(l) && l.length ? l : [{ id: '', name: 'Mi perfil', face: 'a1' }]; };
export const profile = () => profiles().find(p => p.id === me) || profiles()[0];
export const kid = () => profile().kid || 0; // edad máxima, o 0 si es un perfil normal
export const lastProfile = () => read('nemo.last', '');
export function useProfile(id) { me = profiles().some(p => p.id === id) ? id : profiles()[0].id; write('nemo.last', me); }
export function saveProfile(p) {
  const l = profiles(), i = l.findIndex(x => x.id === p.id);
  if (i >= 0) l[i] = p; else { p.id = Date.now().toString(36); l.push(p); if (pref('width')) write(own('prefs', p.id), { width: pref('width') }); }
  return write('nemo.profiles', l) ? p : null;
}
export function removeProfile(id) {
  const rest = profiles().filter(p => p.id !== id), next = rest.find(p => !p.kid)?.id;
  write('nemo.profiles', rest.map(p => p.kid && p.admin === id ? { ...p, admin: next } : p));
  for (const n of ['list', 'later', 'people', 'sagas', 'nope', 'progress', 'prefs', 'tracks', 'used', 'seen', 'votes']) try { localStorage.removeItem(own(n, id)); } catch { /* da igual */ }
}
// Tiempo de vídeo de hoy en un perfil infantil con límite (minutos al día). Infinity si no tiene.
const today = () => new Date().toLocaleDateString('sv');
export const usedToday = (id = me) => { const u = read(own('used', id), null); return u?.day === today() ? u.sec : 0; };
// Minutos por día, de lunes a domingo: null es sin límite y 0, nada. Los perfiles antiguos tenían uno solo para todos.
export const daysOf = p => Array.isArray(p.days) && p.days.length === 7 ? p.days : Array(7).fill(p.limit || null);
export const limitToday = p => p.kid ? daysOf(p)[(new Date().getDay() + 6) % 7] : null;
export const timeLeft = () => { const m = limitToday(profile()); return m == null ? Infinity : m * 60 - usedToday(); };
export const addUse = (sec, id = me) => write(own('used', id), { day: today(), sec: usedToday(id) + sec });
// Quién administra un perfil infantil: puede cambiarlo y dar más tiempo.
export const adminOf = p => p.kid ? profiles().find(x => !x.kid && x.id === p.admin) || null : null;
// Audio y subtítulos elegidos en cada serie.
export const tracks = id => read(own('tracks'), {})[id] || {};
export function setTracks(id, v) { const all = read(own('tracks'), {}), old = all[id]; delete all[id]; all[id] = { ...old, ...v }; write(own('tracks'), Object.fromEntries(Object.entries(all).slice(-150))); }

// ---------- copia de los perfiles, para otro aparato ----------
// No lleva claves, cuentas ni addons. El tamaño de la interfaz es de cada aparato y tampoco va.
const PARTS = ['list', 'later', 'people', 'sagas', 'nope', 'progress', 'prefs', 'tracks', 'seen', 'votes'], plainObject = o => !!o && typeof o === 'object' && !Array.isArray(o);
export function dump() {
  const data = {};
  for (const { id } of profiles()) {
    const d = data[id || '-'] = {}; for (const n of PARTS) d[n] = read(own(n, id), ['list', 'later', 'people', 'sagas', 'nope'].includes(n) ? [] : {});
    d.progress = Object.fromEntries(Object.entries(d.progress).sort((a, b) => b[1].at - a[1].at).slice(0, 150)); delete d.prefs.width;
  }
  return { nemo: 1, profiles: profiles(), data };
}
// Comprueba una copia que llega de fuera y devuelve solo lo que Nemo entiende.
export function checkDump(o) {
  const bad = () => { throw new Error('Esa copia no es de Nemo o está dañada.'); };
  if (o?.nemo !== 1 || !Array.isArray(o.profiles) || !plainObject(o.data)) bad();
  const text = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', ids = new Set();
  const people = o.profiles.slice(0, 20).filter(p => plainObject(p) && /^[a-z0-9]{0,20}$/.test(p.id) && !ids.has(p.id) && ids.add(p.id)).map(p => ({ id: p.id, name: text(p.name, 20).trim() || 'Perfil', face: text(p.face, 30000), kid: [7, 12].includes(p.kid) ? p.kid : 0,
    ...(p.kid && p.limit > 0 && p.limit <= 600 ? { limit: +p.limit } : {}), ...(p.kid && Array.isArray(p.days) && p.days.length === 7 ? { days: p.days.map(d => d === null || !(d >= 0 && d <= 1440) ? null : Math.round(d)) } : {}), ...(p.kid && typeof p.admin === 'string' ? { admin: p.admin.slice(0, 20) } : {}), ...(!p.kid && plainObject(p.pin) && text(p.pin.hash, 80) ? { pin: { salt: text(p.pin.salt, 40), hash: text(p.pin.hash, 80) } } : {}) }));
  if (!people.some(p => !p.kid)) bad();
  const data = {};
  for (const { id } of people) {
    const d = o.data[id || '-'] || {}, obj = v => plainObject(v) ? v : {};
    const titles = l => (Array.isArray(l) ? l : []).filter(x => plainObject(x) && typeof x.id === 'string' && typeof x.type === 'string').slice(0, 1000);
    data[id || '-'] = { list: titles(d.list), later: titles(d.later), nope: (Array.isArray(d.nope) ? d.nope : []).filter(x => typeof x === 'string').slice(0, 2000),
      sagas: (Array.isArray(d.sagas) ? d.sagas : []).filter(x => plainObject(x) && x.id > 0 && Array.isArray(x.films)).slice(0, 200).map(x => ({ id: Number(x.id), name: text(x.name, 80), thumb: text(x.thumb, 300), poster: text(x.poster, 300), background: text(x.background, 300), fav: !!x.fav, late: !!x.late, films: x.films.filter(f => plainObject(f) && typeof f.id === 'string').slice(0, 60).map(f => ({ id: f.id.slice(0, 30), title: text(f.title, 150), date: text(f.date, 10) })) })),
      people: (Array.isArray(d.people) ? d.people : []).filter(x => plainObject(x) && x.id > 0 && typeof x.name === 'string').slice(0, 300).map(x => ({ id: Number(x.id), name: text(x.name, 80), photo: text(x.photo, 300) })),
      progress: Object.fromEntries(Object.entries(obj(d.progress)).filter(([, x]) => plainObject(x) && x.pos >= 0 && x.dur > 0 && x.at > 0).slice(0, 400)),
      prefs: Object.fromEntries(Object.entries(obj(d.prefs)).filter(([k, v]) => k !== 'width' && ['string', 'number', 'boolean'].includes(typeof v))), tracks: Object.fromEntries(Object.entries(obj(d.tracks)).filter(([, v]) => plainObject(v))), votes: Object.fromEntries(Object.entries(obj(d.votes)).filter(([, v]) => v >= 1 && v <= 10).slice(0, 2000)),
      seen: Object.fromEntries(Object.entries(obj(d.seen)).filter(([, v]) => plainObject(v)).slice(0, 1000).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([, x]) => x === 0 || x === 1))])) };
  }
  return { nemo: 1, profiles: people, data };
}
export function restore(o) {
  o = checkDump(o); const width = pref('width'), before = profiles();
  for (const { id } of before) for (const n of [...PARTS, 'used']) try { localStorage.removeItem(own(n, id)); } catch { /* da igual */ }
  let ok = write('nemo.profiles', o.profiles);
  for (const { id } of o.profiles) { const d = o.data[id || '-']; if (width) d.prefs.width = width; for (const n of PARTS) ok = write(own(n, id), d[n]) && ok; }
  if (!ok) throw new Error('No hay sitio para todos los datos en este aparato.');
}
export const stamp = () => { try { return localStorage.getItem(own('progress')) || ''; } catch { return ''; } };

export const myList = () => read(own('list'), []);
export const inList = id => myList().some(x => x.id === id);
export function toggleList(item) {
  const l = myList(), on = l.some(x => x.id === item.id);
  write(own('list'), on ? l.filter(x => x.id !== item.id) : [item, ...l]); told();
  return !on;
}
// Actores y directores favoritos.
export const people = () => read(own('people'), []);
export const inPeople = id => people().some(x => x.id === Number(id));
export function togglePerson({ id, name, photo }) { const l = people(), on = inPeople(id); write(own('people'), on ? l.filter(x => x.id !== Number(id)) : [{ id: Number(id), name, photo: photo || '' }, ...l]); told(); return !on; }
// Títulos que no interesan: no salen en las filas, pero sí al buscarlos.
let nopeRaw = null, nopeSet = new Set(); const nopeList = () => { let t = ''; try { t = localStorage.getItem(own('nope')) || ''; } catch { /* vacío */ } if (t !== nopeRaw) { nopeRaw = t; nopeSet = new Set(read(own('nope'), [])); } return nopeSet; };
export const isNope = t => nopeList().has(t.type + t.id);
export const setNope = (t, on) => { write(own('nope'), [...read(own('nope'), []).filter(x => x !== t.type + t.id), ...(on ? [t.type + t.id] : [])].slice(-2000)); told(); };
export const nopes = () => [...nopeList()];
export const nopeCount = () => nopeList().size;
export const clearNope = () => { write(own('nope'), []); told(); };
// Lo que llega de otro aparato, de golpe: cada clave con sus datos, y las que se han quitado allí.
export function applyLists(where, add, lose) {
  const gone = new Set(lose), split = k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; }; if (!add.length && !gone.size) return;
  if (where === 'nope') { const s = new Set(nopes()); for (const [k] of add) s.add(k.replace('|', '')); for (const k of gone) s.delete(k.replace('|', '')); return write(own('nope'), [...s].slice(-2000)); }
  const name = where === 'fav' ? 'list' : 'later', old = read(own(name), []).filter(x => !gone.has(x.type + '|' + x.id)), titles = add.filter(([k]) => /^(movie|series)\|/.test(k)).map(x => x[1]).filter(x => !old.some(y => y.id === x.id && y.type === x.type)); write(own(name), [...titles, ...old]);
  if (where === 'fav') { const ps = people().filter(x => !gone.has('person|' + x.id)), more = add.filter(([k]) => k.startsWith('person|')).map(x => x[1]).filter(x => !ps.some(y => y.id === x.id)); write(own('people'), [...more, ...ps]); for (const [k] of add) { const [t, v] = split(k); if (t === 'off') setPref('off.' + v, true); } for (const k of gone) { const [t, v] = split(k); if (t === 'off') setPref('off.' + v, undefined); } }
  if (where === 'fav') { for (const [k] of add) { const [t, v] = split(k); if (t === 'orden') setPref('favs.order', v.replace(/-/g, ',')); } for (const k of gone) { const [t, v] = split(k); if (t === 'orden' && pref('favs.order', '') === v.replace(/-/g, ',')) setPref('favs.order', ''); } }
  for (const [k, s] of add) if (k.startsWith('saga|')) putSaga(sagaData(s), where, true); for (const k of gone) { const [t, v] = split(k), s = t === 'saga' && sagas().find(x => x.id === Number(v)); if (s) putSaga(s, where, false); }
}
const told = () => { if (globalThis.dispatchEvent) dispatchEvent(new Event('nemo:lists')); }; // algo ha cambiado aquí
export const sagaData = s => ({ id: s.id, name: s.name, thumb: s.thumb || '', poster: s.poster || '', background: s.background || '', films: s.movies.map(m => ({ id: m.id, title: m.title, date: m.date || '' })) });
// Sagas guardadas enteras, en Favoritos (fav), en Ver más tarde (late) o en las dos.
export const sagas = () => { const l = read(own('sagas'), []); return Array.isArray(l) ? l : []; };
export const sagaIn = (id, where) => !!sagas().find(x => x.id === Number(id))?.[where];
export const setSaga = (s, where, on) => { putSaga(s, where, on); told(); };
function putSaga(s, where, on) { const l = sagas(), old = l.find(x => x.id === s.id), x = { fav: false, late: false, ...old, ...s, [where]: on }; write(own('sagas'), [...(x.fav || x.late ? [x] : []), ...l.filter(y => y.id !== s.id)]); }
export const keepSaga = s => write(own('sagas'), sagas().map(x => x.id === s.id ? { ...x, ...s } : x));
// Cuántas se han visto y cuál toca: la primera sin ver que ya se ha estrenado.
export function sagaState(x) { const { seen } = flags(), now = new Date().toLocaleDateString('sv'), out = x.films.filter(f => f.date && f.date <= now); return { seen: x.films.filter(f => seen.has(f.id)).length, all: x.films.length, next: out.find(f => !seen.has(f.id)) || null }; }
// Ver más tarde: una lista aparte de los favoritos. Una película sale de ella al terminarla.
export const laterList = () => read(own('later'), []);
export const inLater = id => laterList().some(x => x.id === id);
export function toggleLater(item) {
  const l = laterList(), on = l.some(x => x.id === item.id); write(own('later'), on ? l.filter(x => x.id !== item.id) : [item, ...l]); told(); return !on;
}
export const progress = key => read(own('progress'), {})[key];
export function saveProgress(key, info, pos, dur) {
  if (!key || !(pos > 5) || !(dur > 0) || !isFinite(dur)) return;
  const all = read(own('progress'), {});
  all[key] = { ...info, key, pos, dur, done: pos / dur > 0.93, at: Date.now() };
  if (all[key].done && info?.type === 'series') setSeen(info.id, [key], true, false);
  if (all[key].done && info?.type === 'movie' && info.id) { setSeen(info.id, [info.id], true, false); if (inLater(info.id)) write(own('later'), laterList().filter(x => x.id !== info.id)); }
  const keep = Object.values(all).sort((a, b) => b.at - a.at).slice(0, 400);
  write(own('progress'), Object.fromEntries(keep.map(x => [x.key, x]))); if (globalThis.dispatchEvent) dispatchEvent(new CustomEvent('nemo:saved', { detail: all[key] }));
}
// Para la sincronización: todo lo empezado, marcar uno, y meter de golpe lo que llega de otro aparato.
export const entries = () => recent();
export function patchProgress(key, v) { const a = read(own('progress'), {}); if (a[key]) { a[key] = { ...a[key], ...v }; write(own('progress'), a); } }
export function mergeProgress(put, hide) {
  if (!put.length && !hide.length) return; const a = read(own('progress'), {}); for (const k of hide) if (a[k]) a[k].hidden = true; for (const x of put) a[x.key] = x;
  write(own('progress'), Object.fromEntries(Object.values(a).sort((x, y) => y.at - x.at).slice(0, 400).map(x => [x.key, x])));
}
export function addSeen(l) { if (!l.length) return; const a = read(own('seen'), {}); for (const [id, vid] of l) (a[id] = a[id] || {})[vid] = 1; write(own('seen'), a); }
// Episodios vistos por serie: 1 visto, 0 marcado a mano como no visto. Lo marcado manda sobre lo reproducido.
export const seenOf = id => { const m = read(own('seen'), {})[id] || {}; return vid => vid in m ? !!m[vid] : !!progress(vid)?.done; };
// El episodio más avanzado de los marcados como vistos, sin contar los especiales.
export const farthest = id => Object.entries(read(own('seen'), {})[id] || {}).filter(([k, v]) => v && Number(k.split(':').at(-2)) > 0).map(([k]) => k).sort((a, b) => { const [x, y] = [a, b].map(k => k.split(':').slice(-2).map(Number)); return y[0] - x[0] || y[1] - x[1]; })[0] || '';
export const seenCount = (id, season) => Object.entries(read(own('seen'), {})[id] || {}).filter(([k, v]) => v && Number(k.split(':').at(-2)) === season).length;
export function setSeen(id, vids, on, clear = true) {
  const all = read(own('seen'), {}), m = all[id] = all[id] || {}; for (const v of vids) m[v] = on ? 1 : 0; write(own('seen'), all);
  if (clear) { const p = read(own('progress'), {}); for (const v of vids) delete p[v]; write(own('progress'), p); } // deja de salir en Seguir viendo
}
// Favoritos y películas vistas, para las marcas de las carátulas. Se recalcula solo si algo ha cambiado: hay cientos de carátulas.
function seenMovies() { // las marcadas, y las que se han visto enteras salvo que se hayan desmarcado
  const m = read(own('seen'), {}), done = recent().filter(x => x.type === 'movie' && x.done && x.id && m[x.id]?.[x.id] !== 0).map(x => x.id);
  return new Set([...done, ...Object.entries(m).filter(([k, v]) => v[k]).map(([k]) => k)]);
}
let flagsOf = [], flagSet = null;
export function flags() {
  const now = [own('list'), ...['list', 'later', 'seen', 'progress'].map(n => { try { return localStorage.getItem(own(n)) || ''; } catch { return ''; } })];
  if (!flagSet || now.some((x, i) => x !== flagsOf[i])) { flagsOf = now; flagSet = { fav: new Set(myList().map(x => x.id)), late: new Set(laterList().map(x => x.id)), seen: seenMovies() }; }
  return flagSet;
}
export const resumeOf = id => recent().find(x => x.id === id && !x.done && !x.hidden && x.hash);
export function dropProgress(key) { const a = read(own('progress'), {}); delete a[key]; write(own('progress'), a); }
// Sale de Inicio pero conserva el punto; al volver a verlo se guarda de nuevo sin la marca.
export function hideProgress(key) { const a = read(own('progress'), {}); if (a[key]) a[key].hidden = true; write(own('progress'), a); }
export const watching = () => Object.values(read(own('progress'), {})).filter(x => !x.done && !x.hidden).sort((a, b) => b.at - a.at).slice(0, 20);
// Último título del catálogo que se ha visto, para recomendar.
const recent = () => Object.values(read(own('progress'), {})).sort((a, b) => b.at - a.at);
export const lastSeen = () => recent().find(x => String(x.id).startsWith('tmdb:'));
// Series que se siguen: las empezadas y las favoritas, primero lo más reciente.
export function following() {
  const seen = new Set(), all = [...recent().filter(x => x.type === 'series'), ...myList().filter(x => x.type === 'series')];
  return all.filter(x => String(x.id).startsWith('tmdb:') && !seen.has(x.id) && seen.add(x.id)).slice(0, 20).map(({ type, id, title, year, poster, background, thumb }) => ({ type, id, title, year, poster, background, thumb }));
}
export const opened = (id, label) => { const [, s, e] = /^T(\d+) E(\d+)$/.exec(label) || []; return Object.entries(read(own('seen'), {})[id] || {}).some(([k, v]) => v && k.endsWith(`:${s}:${e}`)) || recent().some(x => x.id === id && String(x.sub || '').split(' · ')[0] === label); };
export const pref = (k, d) => read(own('prefs'), {})[k] ?? d;
// Todo lo marcado como visto, para subirlo la primera vez: [serie o película, clave].
export const allSeen = () => Object.entries(read(own('seen'), {})).flatMap(([id, m]) => Object.entries(m).filter(([, v]) => v).map(([k]) => [id, k]));
export const setPref = (k, v) => { write(own('prefs'), { ...read(own('prefs'), {}), [k]: v }); if (k.startsWith('off.') || k === 'favs.order') told(); };
// Ajustes del aparato, iguales para todos los perfiles.
export const shared = (k, d) => read('nemo.shared', {})[k] ?? d;
export const setShared = (k, v) => write('nemo.shared', { ...read('nemo.shared', {}), [k]: v });
// Nota propia de cada título, del 1 al 10.
export const vote = id => read(own('votes'), {})[id] || 0;
export function setVote(id, n) { const a = read(own('votes'), {}); if (n) a[id] = n; else delete a[id]; write(own('votes'), a); }
export function clearWatching() { const a = read(own('progress'), {}); for (const x of Object.values(a)) if (!x.done) x.hidden = true; write(own('progress'), a); }
export const lastOf = id => recent().find(x => x.id === id);
