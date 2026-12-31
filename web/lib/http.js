// En Android y en el programa de PC las peticiones salen por el puente nativo (sin límites CORS). En la web, por fetch.
export const native = globalThis.NemoNative || null;
// La misma app de Android sirve para la tele y para el móvil: en el móvil, interfaz táctil con el reproductor de Android.
export const onTv = !!native?.load && !native.phone?.();
const pending = new Map(); let seq = 0;
globalThis.__http = (id, status, body) => { const p = pending.get(id); pending.delete(id); p?.(status, body); };

export class NetError extends Error {}
export async function http(url, { method = 'GET', headers = {}, form, text, timeout = 20000 } = {}) {
  const body = form ? new URLSearchParams(form).toString() : text;
  if (form) headers = { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' };
  if (native) {
    return new Promise((ok, ko) => {
      const id = ++seq;
      const t = setTimeout(() => { pending.delete(id); ko(new NetError('Tarda demasiado en responder.')); }, timeout);
      pending.set(id, (status, text) => { clearTimeout(t); status ? ok({ status, text }) : ko(new NetError('No se ha podido conectar.')); });
      // Android responde llamando a __http; el PC devuelve una promesa.
      native.http(id, method, url, JSON.stringify(headers), body ?? '')?.then?.(r => globalThis.__http(id, r.status, r.text), () => globalThis.__http(id, 0, ''));
    });
  }
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), timeout);
  try {
    const r = await fetch(url, { method, headers, body, signal: stop.signal });
    return { status: r.status, text: await r.text() };
  } catch {
    throw new NetError(stop.signal.aborted ? 'Tarda demasiado en responder.' : 'No se ha podido conectar.');
  } finally { clearTimeout(t); }
}
// Pide algo al puente nativo y espera su respuesta (texto, o datos en base64).
const ask = (name, timeout, ...args) => new Promise((ok, ko) => {
  const id = ++seq, t = setTimeout(() => { pending.delete(id); ko(new NetError('Tarda demasiado en responder.')); }, timeout);
  pending.set(id, (status, text) => { clearTimeout(t); status ? ok(text) : ko(new NetError('Sin respuesta.')); });
  native[name](id, ...args)?.then?.(r => globalThis.__http(id, r.status, r.text), () => globalThis.__http(id, 0, ''));
});
// Un trozo de un archivo, sin descargarlo entero.
export async function bytes(url, start, length, headers) {
  if (native?.bytes) return Uint8Array.from(atob(await ask('bytes', 20000, url, start, length, JSON.stringify(headers || {}))), c => c.charCodeAt(0));
  const stop = new AbortController(), r = await fetch(url, { headers: { Range: `bytes=${start}-${start + length - 1}` }, signal: stop.signal });
  if (r.status !== 206) { stop.abort(); throw new NetError('El servidor no da trozos.'); }
  return new Uint8Array(await r.arrayBuffer());
}
export const frame = (url, second, headers) => ask('frame', 15000, url, second, JSON.stringify(headers || {}));
export async function json(url, opt) {
  const r = await http(url, opt);
  let data; try { data = JSON.parse(r.text); } catch { throw new Error(`Respuesta no válida (${r.status}).`); }
  return { status: r.status, data };
}
