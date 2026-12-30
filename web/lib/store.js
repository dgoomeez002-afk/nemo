// Progreso y lista en localStorage. Claves y addons (su URL puede llevar claves) van cifrados
// con AES-GCM y una llave no exportable guardada en IndexedDB.
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

let secrets = { tmdb: '', alldebrid: '', addons: [] };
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
  write('nemo.profiles', profiles().filter(p => p.id !== id));
  for (const n of ['list', 'progress', 'prefs']) try { localStorage.removeItem(own(n, id)); } catch { /* da igual */ }
}
export const stamp = () => { try { return localStorage.getItem(own('progress')) || ''; } catch { return ''; } };

export const myList = () => read(own('list'), []);
export const inList = id => myList().some(x => x.id === id);
export function toggleList(item) {
  const l = myList(), on = l.some(x => x.id === item.id);
  write(own('list'), on ? l.filter(x => x.id !== item.id) : [item, ...l]);
  return !on;
}
export const progress = key => read(own('progress'), {})[key];
export function saveProgress(key, info, pos, dur) {
  if (!key || !(pos > 5) || !(dur > 0) || !isFinite(dur)) return;
  const all = read(own('progress'), {});
  all[key] = { ...info, key, pos, dur, done: pos / dur > 0.93, at: Date.now() };
  const keep = Object.values(all).sort((a, b) => b.at - a.at).slice(0, 400);
  write(own('progress'), Object.fromEntries(keep.map(x => [x.key, x])));
}
export function dropProgress(key) { const a = read(own('progress'), {}); delete a[key]; write(own('progress'), a); }
// Sale de Inicio pero conserva el punto; al volver a verlo se guarda de nuevo sin la marca.
export function hideProgress(key) { const a = read(own('progress'), {}); if (a[key]) a[key].hidden = true; write(own('progress'), a); }
export const watching = () => Object.values(read(own('progress'), {})).filter(x => !x.done && !x.hidden).sort((a, b) => b.at - a.at).slice(0, 20);
// Último título del catálogo que se ha visto, para recomendar, y último episodio a medias de una serie.
const recent = () => Object.values(read(own('progress'), {})).sort((a, b) => b.at - a.at);
export const lastSeen = () => recent().find(x => String(x.id).startsWith('tmdb:'));
export const lastEpisode = id => recent().find(x => x.id === id && !x.done);
export const pref = (k, d) => read(own('prefs'), {})[k] ?? d;
export const setPref = (k, v) => write(own('prefs'), { ...read(own('prefs'), {}), [k]: v });
export const lastOf = id => recent().find(x => x.id === id);
