// Aviso de versión nueva en Android TV y PC. La web del iPhone se actualiza sola.
import { h } from './dom.js';
import { native, json } from './http.js';
const LATEST = 'https://api.github.com/repos/dgoomeez002-afk/nemo/releases/latest';
export const newer = (tag, mine) => {
  const n = v => /^v?\d+\.\d+\.\d+$/.test(v) ? v.replace('v', '').split('.').map(Number) : null, a = n(tag), b = n(mine);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
};
let sheet = null, skipped = null, busy = false;
export function close() { if (!sheet || busy) return !!sheet; sheet.remove(); sheet.back?.focus?.(); sheet = null; return true; }

// Las novedades de cada versión son el texto de su Release, hasta la línea de separación.
export const lines = body => String(body || '').split(/\n-{3,}\s*\n/)[0].split('\n').map(l => l.trim()).filter(Boolean).map(l => /^[-*] /.test(l) ? [true, l.slice(2)] : [false, l.replace(/^#+ /, '')]).map(([li, t]) => [li, t.replace(/\*\*/g, '')]);
export const notes = body => h('div', { class: 'notes' }, lines(body).map(([li, t]) => h('p', { class: li ? 'li' : 'sub' }, t)));
let past = null;
export function history() {
  past = past || json(LATEST.replace('/latest', '?per_page=12'), { headers: { Accept: 'application/vnd.github+json' } }).then(({ status, data }) => {
    if (status !== 200) throw new Error('No se han podido cargar las novedades. Prueba más tarde.');
    return data.map(r => ({ version: r.tag_name.replace('v', ''), name: 'Nemo ' + r.tag_name.replace('v', ''), date: new Date(r.published_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }), body: r.body }));
  }).catch(e => { past = null; throw e; });
  return past;
}
export async function check(asked) {
  if (!native?.update) return false;
  const { status, data } = await json(LATEST, { headers: { Accept: 'application/vnd.github+json' } });
  if (status !== 200) throw new Error('No se ha podido consultar si hay versión nueva.');
  if (!newer(data.tag_name, native.version())) return false;
  if (sheet || (!asked && (skipped === data.tag_name || document.querySelector('.player')))) return true;
  show(data.tag_name, data.body); return true;
}
function show(tag, body) {
  const bar = h('i', { style: 'width:0' }), text = h('p', {}, `Tienes la ${native.version()}. Tus ajustes y lo que llevas visto se conservan.`), track = h('span', { class: 'track', hidden: true }, bar);
  const go = h('button', { class: 'main', onclick: () => { busy = true; go.disabled = later.disabled = true; track.hidden = false; text.textContent = 'Descargando…'; native.update(tag); } }, 'Actualizar');
  const later = h('button', { onclick: () => { skipped = tag; close(); } }, 'Ahora no');
  // La app llama aquí con el porcentaje y, si algo falla, con el motivo.
  globalThis.__update = (pct, error) => {
    if (error) { busy = false; go.disabled = later.disabled = false; track.hidden = true; text.textContent = error; go.focus(); return; }
    bar.style.width = pct + '%';
    if (pct >= 100) { busy = false; go.disabled = later.disabled = false; go.textContent = 'Volver a intentarlo'; text.textContent = 'Descargada. Confirma la instalación en la ventana que aparece.'; }
  };
  const back = document.activeElement;
  sheet = h('div', { class: 'overlay sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Actualización' }, h('div', {}, h('h2', {}, `Nemo ${tag.replace('v', '')} ya está disponible`), text, notes(body), track, h('div', { class: 'actions' }, go, later)));
  sheet.back = back; document.body.append(sheet); go.focus();
}
// En el navegador y en el iPhone no hay nada que descargar: basta con volver a cargar la página. Se compara el número de sw.js.
let web = null;
const webVersion = () => fetch('sw.js', { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => /CACHE = '([^']+)'/.exec(t)?.[1] || null);
async function checkWeb() {
  const now = await webVersion(); if (!now) return; if (!web) { web = now; return; }
  if (now === web || skipped === now || sheet || document.querySelector('.player')) return;
  const back = document.activeElement, go = h('button', { class: 'main', onclick: () => location.reload() }, 'Actualizar'), later = h('button', { onclick: () => { skipped = now; close(); } }, 'Ahora no');
  sheet = h('div', { class: 'overlay sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Actualización' }, h('div', {}, h('h2', {}, 'Hay una versión nueva de Nemo'), h('p', {}, 'Se actualiza en un momento. Tus ajustes y lo que llevas visto se conservan.'), h('div', { class: 'actions' }, go, later)));
  sheet.back = back; document.body.append(sheet); go.focus();
}
// Cuándo se mira: al abrir, cada hora y al volver a Nemo si han pasado 15 minutos. Si falla (por ejemplo, sin red), se repite a los 5.
export function start() {
  if (!native?.update && location.protocol === 'file:') return;
  // En el PC el progreso llega como mensaje de la propia ventana.
  if (native?.update) addEventListener('message', e => { if (e.source === window && Array.isArray(e.data?.nemoUpdate)) globalThis.__update?.(...e.data.nemoUpdate); });
  let timer, last = 0; const plan = ms => { clearTimeout(timer); timer = setTimeout(quiet, ms); };
  function quiet() {
    if (document.querySelector('.player,.who')) return plan(15000); // nunca encima de un vídeo ni al elegir perfil
    last = Date.now(); (native?.update ? check() : checkWeb()).then(() => plan(3600e3), () => plan(300e3));
  }
  if (!native?.update) webVersion().then(v => { web = web || v; }, () => {}); // la que se está viendo
  plan(native?.update ? 3000 : 60000); const back = () => { if (!document.hidden && Date.now() - last > 900e3) plan(1500); };
  document.addEventListener('visibilitychange', back); addEventListener('focus', back);
}
