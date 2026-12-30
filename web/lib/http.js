// En Android y en el programa de PC las peticiones salen por el puente nativo (sin límites CORS). En la web, por fetch.
export const native = globalThis.NemoNative || null;
const pending = new Map(); let seq = 0;
globalThis.__http = (id, status, body) => { const p = pending.get(id); pending.delete(id); p?.(status, body); };

export class NetError extends Error {}
export async function http(url, { method = 'GET', headers = {}, form, timeout = 20000 } = {}) {
  const body = form ? new URLSearchParams(form).toString() : undefined;
  if (body !== undefined) headers = { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' };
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
export async function json(url, opt) {
  const r = await http(url, opt);
  let data; try { data = JSON.parse(r.text); } catch { throw new Error(`Respuesta no válida (${r.status}).`); }
  return { status: r.status, data };
}
