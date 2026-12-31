// Mando de consola en el PC y sonidos al moverse. La tele ya convierte sola el mando en teclas.
import { onTv } from './http.js';
import { shared } from './store.js';
const DOWN = { 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight', 0: 'Enter' };
let ctx = null;
export function beep(kind) {
  if (!shared('sounds', false)) return;
  try {
    ctx = ctx || new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = 'sine'; o.frequency.setValueAtTime(kind === 'ok' ? 660 : kind === 'back' ? 300 : 440, t); if (kind === 'ok') o.frequency.linearRampToValueAtTime(880, t + .06);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.05, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + .09); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .1);
  } catch { /* sin sonido */ }
}
function key(k, repeat) {
  const el = document.activeElement || document.body, e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, repeat }), free = el.dispatchEvent(e);
  if (k === 'Enter' && free && !repeat && el.matches('a,button')) el.click();
}
export function start(back) {
  if (onTv) return;
  document.addEventListener('keydown', e => { if (document.querySelector('.player')) return; if (e.key.startsWith('Arrow')) { const was = document.activeElement; setTimeout(() => { if (document.activeElement !== was) beep('move'); }, 0); } else if (e.key === 'Enter' && !e.repeat) beep('ok'); else if (e.key === 'Escape') beep('back'); }, true);
  if (!navigator.getGamepads) return;
  const held = new Map(); let on = false;
  const press = (id, is, fire, again) => { const t = performance.now(), h = held.get(id); if (!is) { if (h && h.up) h.up(); held.delete(id); return; } if (!h) { held.set(id, { at: t, next: t + 420, up: fire(false) }); } else if (again && t > h.next) { h.next = t + 95; fire(true); } };
  const loop = () => {
    if (!on) return; requestAnimationFrame(loop); if (!shared('pad', true) || !document.hasFocus()) return;
    for (const p of navigator.getGamepads()) if (p) {
      const b = i => !!p.buttons[i]?.pressed, x = p.axes[0] || 0, y = p.axes[1] || 0, id = p.index + ':';
      for (const [i, k] of Object.entries(DOWN)) {
        const stick = { ArrowUp: y < -.6, ArrowDown: y > .6, ArrowLeft: x < -.6 && Math.abs(y) < .6, ArrowRight: x > .6 && Math.abs(y) < .6 }[k];
        press(id + k, b(i) || stick, r => { key(k, r); return k === 'Enter' && (() => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }))); }, true);
      }
      press(id + 'B', b(1), () => { beep('back'); back(); }); press(id + 'start', b(9) || b(3), () => { document.querySelector('.player') && key(' '); });
      press(id + 'LB', b(4), r => { globalThis.__media && key('ArrowLeft', r); }, true); press(id + 'RB', b(5), r => { globalThis.__media && key('ArrowRight', r); }, true);
    }
  };
  const look = () => { const was = on; on = [...navigator.getGamepads()].some(Boolean); if (on && !was) loop(); };
  addEventListener('gamepadconnected', look); addEventListener('gamepaddisconnected', () => { held.clear(); setTimeout(look, 0); }); look();
}
