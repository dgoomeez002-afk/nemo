// Convierte la copia de los perfiles en un texto que cabe en un enlace, y al revés.
const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function encode(o) {
  const raw = new TextEncoder().encode(JSON.stringify(o));
  return globalThis.CompressionStream ? 'g' + b64(await through(raw, new CompressionStream('gzip'))) : 'j' + b64(raw);
}
export async function decode(s) {
  try { const b = un64(s.slice(1)); return JSON.parse(new TextDecoder().decode(s[0] === 'g' ? await through(b, new DecompressionStream('gzip')) : b)); }
  catch { throw new Error('Esa copia no es de Nemo o está dañada.'); }
}
// Solo direcciones de la red de casa, con la forma que da la tele.
export const tele = s => /^http:\/\/(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+:\d+\/[a-z2-9]{12}$/.test(s) ? s : null;
