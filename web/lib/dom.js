// Crea elementos sin innerHTML: el texto de addons y APIs nunca se interpreta como código.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  if (tag === 'input' && globalThis.NemoNative?.keyboard && !NemoNative.phone?.() && !['range', 'color'].includes(props?.type)) el.readOnly = true;
  el.append(...kids.flat(9).filter(x => x != null && x !== false && x !== ''));
  return el;
}
export function qr(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), k = 8, c = h('canvas', { class: 'qr', width: (n + 8) * k, height: (n + 8) * k, role: 'img', 'aria-label': 'Código QR' }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * k, (y + 4) * k, k, k);
  return c;
}
const ICONS = {
  search: 'M10.5 3a7.5 7.5 0 1 0 4.6 13.4l5 5 1.5-1.5-5-5A7.5 7.5 0 0 0 10.5 3zm0 2a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z',
  gear: 'M10 2h4l.6 2.7 1.7.7L18.7 4l2.8 2.8-1.4 2.4.7 1.7L23 11.5v1l-2.2.6-.7 1.7 1.4 2.4-2.8 2.8-2.4-1.4-1.7.7L14 22h-4l-.6-2.7-1.7-.7L5.3 20l-2.8-2.8 1.4-2.4-.7-1.7L1 12.5v-1l2.2-.6.7-1.7L2.5 6.8 5.3 4l2.4 1.4 1.7-.7zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  heart: 'M12 21 4 13.2A5.3 5.3 0 0 1 11.5 5.7l.5.5.5-.5A5.3 5.3 0 0 1 20 13.2zM12 18.2l6.6-6.4a3.3 3.3 0 0 0-4.7-4.7L12 9 10.1 7.1a3.3 3.3 0 0 0-4.7 4.7z', hearted: 'M12 21 4 13.2A5.3 5.3 0 0 1 11.5 5.7l.5.5.5-.5A5.3 5.3 0 0 1 20 13.2z',
  prev: 'M15.4 4.6 14 3.2 5.2 12l8.8 8.8 1.4-1.4L8 12z', next: 'M8.6 19.4 10 20.8l8.8-8.8L10 3.2 8.6 4.6 16 12z',
  skipnext: 'M5 5v14l10-7zM16.500 5h2.500v14h-2.500z',
  volume: 'M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05A4.47 4.47 0 0 0 16.5 12zM14 3.23v2.06a7 7 0 0 1 0 13.42v2.06a9 9 0 0 0 0-17.54z', mute: 'M3 9v6h4l5 5V4L7 9zm18.5.9-1.4-1.4-2.6 2.6-2.6-2.6-1.4 1.4 2.6 2.6-2.6 2.6 1.4 1.4 2.6-2.6 2.6 2.6 1.4-1.4-2.6-2.6z',
  back: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z', pause: 'M6 5h4v14H6zm8 0h4v14h-4z', pip: 'M3 4h18v6h-2V6H5v12h6v2H3zm10 8h9v8h-9z', expand: 'M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z', sliders: 'M4 6h9v2H4zm13 0h3v2h-3zm-3-2h2v6h-2zM4 16h3v2H4zm7 0h9v2h-9zm-3-2h2v6H8z',
  cast: 'M3 5h18v14h-7v-2h5V7H5v2H3zm0 12a2 2 0 0 1 2 2H3zm0-4a6 6 0 0 1 6 6H7a4 4 0 0 0-4-4zm0-3a9 9 0 0 1 9 9h-1.8A7.2 7.2 0 0 0 3 11.8z', paste: 'M9 2h6v2h4v18H5V4h4zm0 4H7v14h10V6h-2v2H9z',
  close: 'M6.4 5 5 6.4l5.6 5.6L5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z', info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm-1 6h2v7h-2zm0-3h2v2h-2z', more: 'M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  out: 'M14 3h7v7h-2V6.4l-8.3 8.3-1.4-1.4L17.6 5H14zM5 5h5v2H5v12h12v-5h2v7H3V5z',
  home: 'M12 3 2.5 11h2.7v9h5.3v-6h3v6h5.3v-9h2.7z', tele: 'M3 5h18v12H3zm2 2v8h14V7zm3 12h8v2H8z', reel: 'M3 5h18v14H3zm2 2v2h2V7zm0 4v2h2v-2zm0 4v2h2v-2zm12-8v2h2V7zm0 4v2h2v-2zm0 4v2h2v-2zM9 7v10h6V7z', cloud: 'M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 10.1 4.5 4.5 0 0 1 17.5 19zm0-2h10.5a2.5 2.5 0 0 0 0-5H16v-1a4 4 0 0 0-7.9-.9L8 11H7a3 3 0 0 0 0 6z',
  key: 'M7.5 7a5 5 0 0 1 4.6 3H21v4h-2v3h-4v-3h-2.9A5 5 0 1 1 7.5 7zm0 3.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z', paint: 'M12 3a9 9 0 0 0 0 18c1.2 0 1.9-.9 1.9-1.9 0-1.3-1-1.6-1-2.6 0-.8.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.600-4-8-9-8zM6.800 12.500a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm3-4a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3zm5 0a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3z',
  page: 'M4 4h16v16H4zM6 6v5h5V6zm7 .5v2h5v-2zm0 3.500v2h5v-2zM6 13v2h12v-2zm0 3.500v2h8v-2z', subs: 'M3 5h18v14H3zM6 11v2h4v-2zm6 0v2h6v-2zM6 14.500v2h8v-2zm10 0v2h2v-2z', person: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 10c4.400 0 8 2 8 4.500V20H4v-1.500C4 16 7.600 14 12 14z', phone: 'M7 2h10a1.500 1.500 0 0 1 1.500 1.500v17A1.500 1.500 0 0 1 17 22H7a1.500 1.500 0 0 1-1.500-1.500v-17A1.500 1.500 0 0 1 7 2zm.5 3v12h9V5zM11 18.500v1.500h2v-1.500z',
  eyeoff: 'M12 2a10 10 0 0 1 0 20 10 10 0 0 1 0-20zm0 2a8 8 0 0 0-6.3 12.9L16.9 5.7A8 8 0 0 0 12 4zm6.3 3.1L7.1 18.3A8 8 0 0 0 18.3 7.1z',
  save: 'M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4 3.3 3.3zM4 18h16v2H4z',
  later: 'M12 2a10 10 0 0 1 0 20 10 10 0 0 1 0-20zm0 2a8 8 0 0 0 0 16 8 8 0 0 0 0-16zM11.2 7h1.6v4.7l3.9 2.3-.8 1.4-4.7-2.8z',
  grip: 'M8 4h3v3H8zM13 4h3v3h-3zM8 10.5h3v3H8zM13 10.5h3v3h-3zM8 17h3v3H8zM13 17h3v3h-3z', up: 'M11 20V7.8l-5.6 5.6L4 12l8-8 8 8-1.4 1.4L13 7.8V20z', down: 'M13 4v12.2l5.6-5.6L20 12l-8 8-8-8 1.4-1.4 5.6 5.6V4z', dice: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm3 3.5a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm8 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm-4 3.9a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm-4 3.9a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zm8 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z',
  play: 'M7 4v16l13-8z', plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z', check: 'M9 17.2 4.3 12.5l-1.5 1.5L9 20.2 21.2 8l-1.5-1.5z',
  list: 'M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z', film: 'M3 5h18v14H3zm7 3.5v7l6-3.5z',
  grid: 'M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z', restart: 'M12 5V1L6.5 6 12 11V7a5.5 5.5 0 1 1-5.5 5.5h-2A7.5 7.5 0 1 0 12 5z',
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ic'); p.setAttribute('d', ICONS[name]); p.setAttribute('fill-rule', 'evenodd'); s.append(p);
  return s;
}
let timer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 4000);
}
export const webUrl = u => { try { return ['http:', 'https:'].includes(new URL(u).protocol) ? u : null; } catch { return null; } };
export const size = b => !b ? '' : b >= 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
