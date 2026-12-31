// Mando de TV y teclado: las flechas llevan el foco al elemento más cercano en esa dirección.
import { native } from './http.js';
const SEL = 'a[href]:not([tabindex="-1"]),button:not([disabled]):not([tabindex="-1"]),input,select';
const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const all = () => [...([...document.querySelectorAll('.overlay')].pop() || document).querySelectorAll(SEL)].filter(e => e.getClientRects().length);

// on.focus(el) puede encargarse del desplazamiento; on.edge(tecla, el) actúa cuando no hay nada más allá.
export const on = {};
export function move(key) {
  if (on.step?.(key, document.activeElement)) return true;
  const [dx, dy] = DIR[key], cur = document.activeElement, els = all();
  if (!els.includes(cur)) { (els.find(e => e.closest('#view,.overlay')) || els[0])?.focus(); return true; }
  const a = cur.getBoundingClientRect(); let best, score = Infinity;
  // Arriba y abajo no saltan de columna: ni en Ajustes, ni al editar un perfil, ni en la ficha.
  const walls = dy ? [['.parts,.panel,.side,.duo>.stack', '.prefs,.duo'], ['.cols>*', '.cols']].map(([c, s]) => { const col = cur.closest(c); return [col, col?.closest(s)]; }).filter(([, s]) => s) : [];
  for (const e of els) {
    if (e === cur || walls.some(([col, all]) => all.contains(e) && !col.contains(e))) continue;
    const b = e.getBoundingClientRect(); let main, cross;
    if (dx) {
      if (b.top >= a.bottom || b.bottom <= a.top) continue;
      main = dx > 0 ? b.left - a.right : a.left - b.right; cross = Math.abs(b.top + b.bottom - a.top - a.bottom) / 2;
    } else {
      main = dy > 0 ? b.top - a.bottom : a.top - b.bottom;
      cross = Math.max(0, b.left - a.right, a.left - b.right) + Math.abs(b.left - a.left) * .05;
    }
    if (main < -4) continue;
    const s = Math.max(0, main) * (dx ? 1 : 3) + cross;
    if (s < score) { score = s; best = e; }
  }
  if (dy > 0 && cur.closest('#bar')) best = els.find(e => e.matches('.seek input')) || best; // en el buscador, primero el campo
  if (!best && dx) { // en la ficha, izquierda y derecha cambian de columna aunque no estén a la misma altura
    const duo = cur.closest('.duo,.prefs'), mid = (a.top + a.bottom) / 2;
    for (const e of duo ? els : []) {
      const b = e.getBoundingClientRect(); if (!duo.contains(e) || (dx > 0 ? b.left < a.right : b.right > a.left)) continue;
      const s = Math.abs((b.top + b.bottom) / 2 - mid) + Math.abs(b.left - a.left) * .01; if (s < score) { score = s; best = e; }
    }
  }
  if (!best) return !!on.edge?.(key, cur);
  best.focus({ preventScroll: true });
  if (on.focus?.(best)) return true;
  best.scrollIntoView({ block: best.closest('#bar') ? 'nearest' : 'center', inline: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  return true;
}
// En la tele un campo solo se edita al pulsar OK encima: pasar por él no abre el teclado.
export const guard = root => { if (native?.keyboard) root.querySelectorAll('input:not([readonly]):not([type=range]):not([type=color])').forEach(i => { if (i !== document.activeElement) i.readOnly = true; }); };
export function start() {
  if (native?.keyboard) { new MutationObserver(() => guard(document)).observe(document.body, { childList: true, subtree: true }); guard(document); }
  document.addEventListener('keydown', e => {
    const el = document.activeElement, text = el?.matches('input:not([type=range]):not([type=color])');
    if (e.target.closest?.('video')) return;
    if (e.key in DIR && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (el?.matches('select') || (el?.matches('[type=range]') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) || (text && !el.readOnly && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) return;
      if (move(e.key)) e.preventDefault();
    } else if (e.key === 'Enter' && text && native?.keyboard && el.readOnly) {
      e.preventDefault(); el.readOnly = false; el.blur(); el.focus(); native.keyboard();
    }
  });
  document.addEventListener('focusout', e => { if (native?.keyboard && e.target.matches?.('input') && document.activeElement !== e.target) setTimeout(() => { if (document.activeElement !== e.target) e.target.readOnly = true; }, 0); });
}
