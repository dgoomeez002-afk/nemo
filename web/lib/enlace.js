// Hacer cosas con el móvil en un PC o un navegador: los dos se conectan directamente (WebRTC).
// Para encontrarse usan el servidor público de PeerJS, que solo pasa el saludo inicial, y va cifrado con una clave que únicamente está en el QR.
const HELLO = 'wss://0.peerjs.com/peerjs?key=peerjs&version=1.5.4', ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
const abc = 'abcdefghijkmnpqrstuvwxyz23456789', rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => abc[x & 31]).join('');
const to64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const from64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const lock = async (key, o) => { const iv = crypto.getRandomValues(new Uint8Array(12)); return to64(iv) + '.' + to64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(o)))); };
const open = async (key, s) => { const [iv, d] = String(s).split('.').map(from64); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, d))); };
export const possible = () => !!(globalThis.RTCPeerConnection && globalThis.WebSocket && globalThis.crypto?.subtle);

function hello(id, on) {
  let ws, beat, dead = false, tries = 0; const token = rand(12);
  const ready = new Promise((ok, ko) => { (function join() {
    ws = new WebSocket(`${HELLO}&id=${id}&token=${token}`);
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.type === 'OPEN') { tries = 0; ok(); } else if (m.type === 'ERROR' || m.type === 'ID-TAKEN') ko(new Error('No se ha podido preparar la conexión.')); else on(m); };
    ws.onclose = () => { clearInterval(beat); if (dead) return; if (++tries > 4) return ko(new Error('No hay conexión con el servicio que une los dos aparatos.')); setTimeout(() => dead || join(), 1500 * tries); };
    beat = setInterval(() => { if (ws.readyState === 1) ws.send('{"type":"HEARTBEAT"}'); }, 5000);
  })(); });
  return { ready, send: (type, dst, payload) => ws.send(JSON.stringify({ type, dst, payload })), stop() { dead = true; clearInterval(beat); ws.close(); } };
}
// La descripción se manda de una vez, con las direcciones ya encontradas.
const settled = pc => new Promise(ok => { if (pc.iceGatheringState === 'complete') return ok(); const t = setTimeout(ok, 3000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); });

// El PC: espera al otro. ask(texto, responder) atiende lo que pide. alone: si no hay servicio, vale con las pestañas de este navegador.
export async function wait(ask, alone) {
  const id = 'nemo-' + rand(20), raw = crypto.getRandomValues(new Uint8Array(32)), key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']), all = new Set();
  const h = hello(id, async m => {
    if (m.type !== 'OFFER') return; let offer; try { offer = await open(key, m.payload.e); } catch { return; } // sin la clave del QR no se atiende a nadie
    const pc = new RTCPeerConnection(ICE); all.add(pc); pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) { pc.close(); all.delete(pc); } };
    pc.ondatachannel = e => { const c = e.channel; c.onmessage = x => { let q; try { q = JSON.parse(x.data); } catch { return; } ask(JSON.stringify({ action: q.action, value: q.value }), out => { if (c.readyState === 'open') c.send(JSON.stringify({ n: q.n, out: JSON.parse(out) })); }); }; };
    try { await pc.setRemoteDescription(offer); await pc.setLocalDescription(await pc.createAnswer()); await settled(pc); h.send('ANSWER', m.src, { e: await lock(key, pc.localDescription) }); } catch { pc.close(); all.delete(pc); }
  });
  // Si se abre en el mismo navegador, las dos pestañas hablan entre ellas, sin internet.
  const code = to64(raw), near = globalThis.BroadcastChannel ? new BroadcastChannel(id) : null;
  if (near) near.onmessage = ({ data: q }) => { if (q?.code !== code || !q.from) return; if (q.action === 'hola') near.postMessage({ to: q.from, n: q.n, out: {} }); else ask(JSON.stringify({ action: q.action, value: q.value }), out => near.postMessage({ to: q.from, n: q.n, out: JSON.parse(out) })); };
  try { await h.ready; } catch (e) { h.stop(); if (!alone || !near) throw e; }
  return { path: id + '/' + code, stop() { h.stop(); near?.close(); for (const pc of all) pc.close(); all.clear(); } };
}

// El móvil: se conecta al PC y le manda cosas.
const wrap = (send, alive, stop, waiting) => { let n = 0; return { alive, stop, ask: (action, value, ms = 45000) => new Promise((ok, ko) => {
  if (!alive()) return ko(new Error('Se ha cortado la conexión.')); const k = ++n, t = setTimeout(() => { waiting.delete(k); ko(new Error('El otro aparato no contesta.')); }, ms);
  waiting.set(k, out => { clearTimeout(t); out.error ? ko(new Error(out.error)) : ok(out); }); send({ n: k, action, value });
}) }; };
export async function join(id, code) {
  if (globalThis.BroadcastChannel) {
    const b = new BroadcastChannel(id), from = rand(12), waiting = new Map(); let on = true; b.onmessage = ({ data: m }) => { if (m?.to !== from) return; const f = waiting.get(m.n); waiting.delete(m.n); f?.(m.out); };
    const l = wrap(m => b.postMessage({ ...m, code, from }), () => on, () => { on = false; b.close(); }, waiting); try { await l.ask('hola', '', 500); return l; } catch { l.stop(); } // no es este navegador
  }
  const key = await crypto.subtle.importKey('raw', from64(code), 'AES-GCM', false, ['encrypt', 'decrypt']), pc = new RTCPeerConnection(ICE), c = pc.createDataChannel('nemo'), waiting = new Map(); let h, met = false;
  c.onmessage = e => { const { n, out } = JSON.parse(e.data), f = waiting.get(n); waiting.delete(n); f?.(out); };
  const up = new Promise((ok, ko) => {
    c.onopen = ok; pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') ko(new Error('Los dos aparatos no se ven. Ponlos en la misma wifi y prueba otra vez.')); };
    setTimeout(() => ko(new Error(met ? 'Los dos aparatos no se ven. Ponlos en la misma wifi y prueba otra vez.' : 'El otro aparato no contesta. Vuelve a pulsar «Hacerlo con el móvil» y usa el enlace nuevo.')), 20000);
    h = hello('nemo-' + rand(20), async m => { if (m.type === 'ANSWER') try { met = true; await pc.setRemoteDescription(await open(key, m.payload.e)); } catch { ko(new Error('Ese enlace no vale.')); } else if (m.type === 'EXPIRE') ko(new Error('Ese enlace ya no está abierto. Vuelve a pulsar «Hacerlo con el móvil» y usa el nuevo.')); });
    h.ready.then(async () => { await pc.setLocalDescription(await pc.createOffer()); await settled(pc); h.send('OFFER', id, { e: await lock(key, pc.localDescription) }); }).catch(ko);
  });
  try { await up; } catch (e) { h.stop(); pc.close(); throw e; } h.stop();
  return wrap(m => c.send(JSON.stringify(m)), () => c.readyState === 'open', () => pc.close(), waiting);
}
