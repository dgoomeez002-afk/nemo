// ¿Algún addon tiene un vídeo que se pueda abrir? Pocas consultas a la vez y con memoria de un día.
import { webUrl } from './dom.js';
import * as ext from './addons.js';
import { external } from './tmdb.js';
import { pref } from './store.js';
const DAY = 864e5, mark = () => ext.addons().map(a => a.url).join('|').split('').reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
let memory; try { memory = JSON.parse(localStorage.getItem('nemo.available')) || {}; } catch { memory = {}; }
const keep = (k, ok) => {
  memory[k] = [ok ? 1 : 0, Date.now()];
  const l = Object.entries(memory); if (l.length > 1500) memory = Object.fromEntries(l.sort((a, b) => b[1][1] - a[1][1]).slice(0, 1000));
  try { localStorage.setItem('nemo.available', JSON.stringify(memory)); } catch { /* sin sitio: se vuelve a consultar */ }
};
export const opens = s => !!(webUrl(s.url) || webUrl(s.externalUrl) || s.ytId);
export const filtering = () => pref('onlyPlayable', true) && ext.addons().some(a => a.manifest.resources.some(r => (r.name || r) === 'stream'));

let busy = 0; const queue = [];
const slot = () => busy < 4 ? (busy++, Promise.resolve()) : new Promise(r => queue.push(r));
const free = () => { const n = queue.shift(); n ? n() : busy--; };

export async function available(t, alive) {
  const k = `${mark()}:${t.type}:${t.id}`, m = memory[k];
  if (m && Date.now() - m[1] < (m[0] ? DAY : DAY / 4)) return !!m[0];
  await slot();
  try {
    if (!alive()) return false;
    let id = String(t.id); if (id.startsWith('tmdb:')) id = await external(t.type, id) || id;
    if (t.type === 'series') { if (!/^(tt|tmdb:)/.test(id)) return true; id += ':1:1'; } // en series se mira el primer episodio
    let failed = false;
    for (const a of ext.streamAddons(t.type, id)) {
      try { if ((await ext.streams(a, t.type, id)).some(opens)) { keep(k, true); return true; } } catch { failed = true; }
    }
    if (!failed) keep(k, false);
    return false;
  } catch { return false; } finally { free(); }
}
