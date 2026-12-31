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

// El PC: espera al móvil. ask(texto, responder) atiende lo que pide.
export async function wait(ask) {
  const id = 'nemo-' + rand(20), raw = crypto.getRandomValues(new Uint8Array(32)), key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']), all = new Set();
  const h = hello(id, async m => {
    if (m.type !== 'OFFER') return; let offer; try { offer = await open(key, m.payload.e); } catch { return; } // sin la clave del QR no se atiende a nadie
    const pc = new RTCPeerConnection(ICE); all.add(pc); pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) { pc.close(); all.delete(pc); } };
    pc.ondatachannel = e => { const c = e.channel; c.onmessage = x => { let q; try { q = JSON.parse(x.data); } catch { return; } ask(JSON.stringify({ action: q.action, value: q.value }), out => { if (c.readyState === 'open') c.send(JSON.stringify({ n: q.n, out: JSON.parse(out) })); }); }; };
    try { await pc.setRemoteDescription(offer); await pc.setLocalDescription(await pc.createAnswer()); await settled(pc); h.send('ANSWER', m.src, { e: await lock(key, pc.localDescription) }); } catch { pc.close(); all.delete(pc); }
  });
  try { await h.ready; } catch (e) { h.stop(); throw e; }
  return { path: id + '/' + to64(raw), stop() { h.stop(); for (const pc of all) pc.close(); all.clear(); } };
}

// El móvil: se conecta al PC y le manda cosas.
export async function join(id, code) {
  const key = await crypto.subtle.importKey('raw', from64(code), 'AES-GCM', false, ['encrypt', 'decrypt']), pc = new RTCPeerConnection(ICE), c = pc.createDataChannel('nemo'), waiting = new Map(); let n = 0, h;
  c.onmessage = e => { const { n, out } = JSON.parse(e.data), f = waiting.get(n); waiting.delete(n); f?.(out); };
  const up = new Promise((ok, ko) => {
    c.onopen = ok; pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') ko(new Error('El móvil y el otro aparato no se ven. Ponlos en la misma wifi y vuelve a escanear el código.')); };
    setTimeout(() => ko(new Error('El otro aparato no contesta. Vuelve a abrir el código y escanéalo otra vez.')), 20000);
    h = hello('nemo-' + rand(20), async m => { if (m.type === 'ANSWER') try { await pc.setRemoteDescription(await open(key, m.payload.e)); } catch { ko(new Error('Ese código no vale. Escanéalo otra vez.')); } else if (m.type === 'EXPIRE') ko(new Error('El código ya no está abierto. Vuelve a abrirlo y escanéalo otra vez.')); });
    h.ready.then(async () => { await pc.setLocalDescription(await pc.createOffer()); await settled(pc); h.send('OFFER', id, { e: await lock(key, pc.localDescription) }); }).catch(ko);
  });
  try { await up; } catch (e) { h.stop(); pc.close(); throw e; } h.stop();
  return { alive: () => c.readyState === 'open', stop: () => pc.close(), ask: (action, value) => new Promise((ok, ko) => {
    if (c.readyState !== 'open') return ko(new Error('Se ha cortado la conexión.')); const k = ++n, t = setTimeout(() => { waiting.delete(k); ko(new Error('El otro aparato no contesta.')); }, 45000);
    waiting.set(k, out => { clearTimeout(t); out.error ? ko(new Error(out.error)) : ok(out); }); c.send(JSON.stringify({ n: k, action, value }));
  }) };
}
