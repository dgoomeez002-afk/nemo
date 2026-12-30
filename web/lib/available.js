// Recuerda qué películas no tenían ninguna fuente al abrirlas, para no volver a enseñarlas ese día.
// Nunca consulta a los addons por su cuenta: hacerlo por cada carátula saturaba sus servidores.
import { webUrl } from './dom.js';
import * as ext from './addons.js';
import { pref } from './store.js';
const KEY = 'nemo.empty', LIFE = 12 * 3600e3;
try { localStorage.removeItem('nemo.available'); } catch { /* da igual */ }
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const id = t => `${ext.addons().map(a => a.url).join('|').split('').reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)}:${t.type}:${t.id}`;
export const opens = s => !!(webUrl(s.url) || webUrl(s.externalUrl) || s.ytId);
export function remember(t, found) {
  const now = Date.now(), all = Object.fromEntries(Object.entries(read()).filter(([, at]) => now - at < LIFE));
  found ? delete all[id(t)] : all[id(t)] = now;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* sin sitio */ }
}
export function visible(items) {
  if (!pref('onlyPlayable', true)) return items;
  const all = read(), now = Date.now();
  return items.filter(t => !(now - all[id(t)] < LIFE));
}
