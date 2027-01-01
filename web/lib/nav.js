// Mando de TV y teclado: las flechas llevan el foco al elemento más cercano en esa dirección.
import { native, onTv } from './http.js';
const SEL = 'a[href]:not([tabindex="-1"]),button:not([disabled]):not([tabindex="-1"]),input,select';
const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const all = () => [...([...document.querySelectorAll('.overlay')].pop() || document).querySelectorAll(SEL)].filter(e => e.getClientRects().length);

// on.focus(el) puede encargarse del desplazamiento; on.edge(tecla, el) actúa cuando no hay nada más allá.
export const on = {};
// Con pulsaciones seguidas se salta directo a cada sitio: una animación reiniciada en cada pulsación nunca llega y el foco se pierde de vista.
let last = 0, quick = false, rest = 0, painting = false;
const still = matchMedia('(prefers-reduced-motion:reduce)');
export const glide = () => quick || still.matches ? 'auto' : 'smooth';
export const rapid = () => quick;
const inView = e => { const r = e.getBoundingClientRect(); return r.bottom > 40 && r.top < innerHeight - 40 && r.right > 0 && r.left < innerWidth; };
export function move(key) {
  const t = performance.now(); quick = t - last < 280; last = t; clearTimeout(rest);
  const done = step(key);
  // Al parar, se comprueba que lo enfocado se ve; si algo cortó el desplazamiento, se termina.
  rest = setTimeout(function settle() { const e = document.activeElement; quick = false; if (!e || e === document.body || e.closest('.overlay') || inView(e)) return; quick = true; if (!on.focus?.(e)) e.scrollIntoView({ block: 'center', inline: 'center' }); quick = false; }, 420);
  return done;
}
function step(key) {
  if (on.step?.(key, document.activeElement)) return true;
  const [dx, dy] = DIR[key], cur = document.activeElement, line = dx && cur?.closest('.shelf .row');
  if (line) { // dentro de una fila basta con el vecino, sin medir toda la pantalla
    const l = [...line.querySelectorAll(SEL)], to = l[l.indexOf(cur) + dx]; if (to) { land(to); return true; }
  }
  const els = all();
  if (!els.includes(cur)) { const l = els.filter(e => e.closest('#view,.overlay')); (l.find(inView) || l[0] || els[0])?.focus(); return true; } // sin selección, se sigue por lo que se ve
  const a = cur.getBoundingClientRect(); let best, score = Infinity;
  // Arriba y abajo no saltan de columna: ni en Ajustes, ni al editar un perfil, ni en la ficha.
  const walls = dy ? [['.parts,.panel,.side,.duo>.stack', '.prefs,.duo'], ['.cols>*', '.cols'], ['.fleft,.fright', '.finder']].map(([c, s]) => { const col = cur.closest(c); return [col, col?.closest(s)]; }).filter(([, s]) => s) : [];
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
    const duo = cur.closest('.duo,.prefs,.finder'), mid = (a.top + a.bottom) / 2;
    for (const e of duo ? els : []) {
      const b = e.getBoundingClientRect(); if (!duo.contains(e) || (dx > 0 ? b.left < a.right : b.right > a.left)) continue;
      const s = Math.abs((b.top + b.bottom) / 2 - mid) + Math.abs(b.left - a.left) * .01; if (s < score) { score = s; best = e; }
    }
  }
  if (!best) return !!on.edge?.(key, cur);
  land(best); return true;
}
function land(best) {
  best.focus({ preventScroll: true });
  if (on.focus?.(best)) return;
  best.scrollIntoView({ block: best.closest('#bar') ? 'nearest' : 'center', inline: 'center', behavior: glide() });
}
// En la tele un campo solo se edita al pulsar OK encima: pasar por él no abre el teclado.
export const guard = root => { if (onTv) root.querySelectorAll('input:not([readonly]):not([type=range]):not([type=color])').forEach(i => { if (i !== document.activeElement) i.readOnly = true; }); };
export function start() {
  if (onTv) { new MutationObserver(() => guard(document)).observe(document.body, { childList: true, subtree: true }); guard(document); }
  document.addEventListener('keydown', e => {
    const el = document.activeElement, text = el?.matches('input:not([type=range]):not([type=color])');
    if (e.target.closest?.('video')) return;
    if (e.key in DIR && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (el?.matches('select') || (el?.matches('[type=range]') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) || (text && !el.readOnly && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) return;
      // Tecla mantenida: una por fotograma, para que un aparato lento no acumule pulsaciones y siga moviéndose al soltar.
      if (e.repeat && painting) return e.preventDefault();
      painting = true; requestAnimationFrame(() => { painting = false; });
      if (move(e.key)) e.preventDefault();
    } else if (e.key === 'Enter' && text && onTv && el.readOnly) {
      e.preventDefault(); el.readOnly = false; el.blur(); el.focus(); native.keyboard();
    }
  });
  document.addEventListener('focusout', e => { if (onTv && e.target.matches?.('input') && document.activeElement !== e.target) setTimeout(() => { if (document.activeElement !== e.target) e.target.readOnly = true; }, 0); });
}
