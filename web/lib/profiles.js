// Piezas de los perfiles: cara, foto y PIN.
import { h } from './dom.js';

export const FACES = { a1: ['#103540', '#83e0c4', '#3f9c93'], a2: ['#152c66', '#7fb0ff', '#3f6fd0'], a3: ['#521620', '#ff8d80', '#c04a4a'], a4: ['#38206b', '#c39dff', '#7f55cf'],
  a5: ['#5a3a08', '#ffc65c', '#cf8a1e'], a6: ['#12462c', '#6fdc9b', '#2f9a5e'], a7: ['#5c1d45', '#ff94ca', '#c44f8e'], a8: ['#2c2c31', '#f0f0f0', '#9a9aa3'] };
export const photo = s => typeof s === 'string' && s.length < 30000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s);
export function face(id) {
  if (photo(id)) return h('span', { class: 'face' }, h('img', { src: id, alt: '' }));
  const [back, fish, fin] = FACES[id] || FACES.a1;
  return h('span', { class: 'face', style: `--fish:${fish};--fin:${fin};background:${back}` }, document.querySelector('.brand svg').cloneNode(true));
}
// Recorta la foto al centro y la deja pequeña. No sale del aparato.
export async function shrink(file) {
  const img = await createImageBitmap(file), side = Math.min(img.width, img.height), c = h('canvas', { width: 192, height: 192 });
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 192, 192);
  for (const q of [.82, .6, .4]) { const s = c.toDataURL('image/jpeg', q); if (photo(s)) return s; }
  throw new Error('No se ha podido usar esa foto.');
}
async function digest(pin, salt) {
  const text = salt + ':' + pin;
  if (!globalThis.crypto?.subtle) return 'x' + [...text].reduce((n, c) => (n * 33 + c.charCodeAt(0)) >>> 0, 5381);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function lock(pin) { const salt = Math.random().toString(36).slice(2); return { salt, hash: await digest(pin, salt) }; }
export const opens = async (saved, pin) => await digest(pin, saved.salt) === saved.hash;
