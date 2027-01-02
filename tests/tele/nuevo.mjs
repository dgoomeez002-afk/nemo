// El vídeo en pequeño y las descargas, en un Android emulado (tele o móvil).
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 26 });
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 40000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await f(); if (last) return last; } catch (e) { last = e.message; } await wait(500); } throw new Error('No llega: ' + what + ' (' + JSON.stringify(last) + ')'); };
mkdirSync('capturas', { recursive: true });
const shot = n => writeFileSync(`capturas/${n}.png`, adb('exec-out', 'screencap', '-p'));
const key = async (...k) => { for (const x of k) { adb('shell', 'input', 'keyevent', x); await wait(600); } };
adb('shell', 'am', 'start', '-W', '-n', 'app.nemo.tv/.MainActivity');
const page = await until('la interfaz', async () => {
  const pid = adb('shell', 'pidof', 'app.nemo.tv').toString().trim();
  adb('forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + pid);
  return (await (await fetch('http://127.0.0.1:9222/json')).json()).find(p => p.url.includes('appassets'));
}, 120000);
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const wait4 = new Map(), errors = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) wait4.get(d.id)?.(d); else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise(r => { wait4.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async e => { const r = (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
await send('Runtime.enable');
console.log('WebView', await js('navigator.userAgent'));
await until('la app', () => js("!!document.querySelector('nav')"));
await js("window.S=null;0"); await wait(3000); shot('0-inicio');
const text = s => js(`document.querySelector(${JSON.stringify(s)})?.innerText||''`);
const state = () => js('JSON.stringify(window.S)').then(JSON.parse);
const ok = (n, v) => { console.log((v ? 'BIEN  ' : 'MAL   ') + n); if (!v) process.exitCode = 1; };
const tv = !(await js('NemoNative.phone()')), SRV = 'http://10.0.2.2:8000/';
const play = (o = '') => js(`import('/lib/player.js').then(m=>{document.activeElement.blur?.();m.play({url:'${SRV}v.mkv',title:'Prueba',heading:'Prueba de Nemo',key:'prueba',info:{title:'Prueba',sub:'Película'}${o}})});0`);
const st = () => js("JSON.stringify((document.querySelector('.player,.mini-player')?.remote.state())||null)").then(JSON.parse), moving = async () => { const x = await st(); if (x?.error) throw new Error(x.error); return x?.playing && x.pos > 1 && x; };
// El color de un punto de la pantalla: para saber si ahí hay vídeo o negro.
const look = n => { shot(n); const s = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', `capturas/${n}.png`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-vf', 'scale=480:-2', '-'], { maxBuffer: 1 << 26 }); return { at: (x, y) => { const w = 480, h = s.length / 3 / w, i = (Math.round(y * (h - 1)) * w + Math.round(x * (w - 1))) * 3; return [s[i], s[i + 1], s[i + 2]]; } }; };
const place = async () => JSON.parse(await js("(()=>{const r=document.querySelector('.mini-player').getBoundingClientRect(),t=parseFloat(getComputedStyle(document.querySelector('.mini-player')).paddingTop);return JSON.stringify({x:r.left/innerWidth,y:(r.top+t)/innerHeight,w:r.width/innerWidth,h:r.width*.5625/innerHeight,sh:screen.height,ih:innerHeight})})()"));
const colours = (p, q) => { const l = []; for (const a of [.08, .25, .42, .58, .75, .92]) l.push(p.at(q.x + q.w * a, q.y0 + q.h * .5)); return l; };
// En el móvil la página no ocupa la barra de estado: se corrige con lo que dice el sistema.
const frame = async () => { const q = await place(); q.y0 = q.y; if (!tv) { const top = Number(/ITYPE_STATUS_BAR.*?frame=\[0,0\]\[\d+,(\d+)\]|statusBars.*?frame=\[0,0\]\[\d+,(\d+)\]/s.exec(adb('shell', 'dumpsys', 'window').toString())?.slice(1).find(Boolean) || 0); const full = Number(/(\d+)x(\d+)/.exec(adb('shell', 'wm', 'size').toString())[2]), page = await js('innerHeight*devicePixelRatio'); q.y0 = (top + q.y * page) / full; q.h = q.h * page / full; } return q; };
const video = async n => { const q = await frame(), l = colours(look(n), q), kinds = new Set(l.map(c => c.map(v => v > 128 ? 1 : 0).join(''))); console.log('   ', n, JSON.stringify(q), JSON.stringify(l)); return kinds.size >= 3; };
await wait(6000); await js("[...document.querySelectorAll('.overlay button')].find(b=>b.textContent==='Ahora no')?.click();0"); // el aviso de versión nueva
await play(); await until('el vídeo', moving); await wait(6000);
if (tv) { await key('KEYCODE_DPAD_DOWN'); shot('a1-botones'); ok('▼ va a los botones: ' + await js("document.querySelector('.picked')?.ariaLabel"), await js("!!document.querySelector('.picked')&&!document.querySelector('.menuing')")); for (let i = 0; i < 8 && await js("document.querySelector('.picked')?.ariaLabel") !== 'Ver en pequeño'; i++) await key('KEYCODE_DPAD_RIGHT'); await key('KEYCODE_DPAD_CENTER'); } else await js("document.querySelector('[aria-label=\"Ver en pequeño\"]').click();0");
await wait(2500); ok('se ve el vídeo en pequeño', await video('a2-pequeno'));
const p0 = (await st()).pos; await wait(2500); ok('sigue avanzando', (await st()).pos > p0 + 1);
if (tv) { ok('queda elegido', await js("document.activeElement===document.querySelector('.mini-player')")); await key('KEYCODE_DPAD_LEFT'); ok('◀ vuelve a la página', await js("document.activeElement!==document.querySelector('.mini-player')")); }
await js("location.hash='#/ajustes/apariencia';0"); await wait(2500); ok('se ve en otra página', await video('a3-ajustes'));
await js("document.querySelector('.mini-player').size(1.4);0"); await wait(1200); ok('más grande', await video('a4-grande'));
if (tv) {
  await js("document.querySelector('.smallbtn').focus();0"); adb('shell', 'input', 'keyevent', '--longpress', 'KEYCODE_DPAD_CENTER'); await wait(1500); shot('a5-menu'); ok('menú por delante del vídeo', await js("!!document.querySelector('.pop')")); await key('KEYCODE_BACK'); await wait(800);
  adb('shell', 'input', 'keyevent', '--longpress', 'KEYCODE_BACK'); await wait(2000); ok('mantener Atrás lo agranda', await js("!!document.querySelector('.player')"));
} else {
  const q = await frame(), [W, H] = /(\d+)x(\d+)/.exec(adb('shell', 'wm', 'size').toString()).slice(1).map(Number), X = Math.round((q.x + q.w / 2) * W), Y = Math.round((q.y0 + q.h / 2) * H);
  adb('shell', 'input', 'swipe', X, Y, Math.round(W * .3), Math.round(H * .25), 500); await wait(1200); ok('se arrastra a otra esquina: ' + await js("document.querySelector('.mini-player').dataset.c"), (await js("document.querySelector('.mini-player').dataset.c")).startsWith('t')); ok('y se ve allí', await video('a5-arrastrado'));
  const r = await frame(); adb('shell', 'input', 'tap', Math.round((r.x + r.w / 2) * W), Math.round((r.y0 + r.h / 2) * H)); await wait(3500);
}
if (await js("!!document.querySelector('.mini-player')")) await js("document.querySelector('.mini-player').big();0"); await wait(2500);
shot('a6-entero'); ok('vuelve a pantalla completa', await js("!!document.querySelector('.player')")); await js("document.querySelector('.player').close();0"); await wait(1500);
// Descargas, con el gestor de verdad del aparato.
const down = (w, v) => js(`NemoNative.down(${JSON.stringify(w)},${JSON.stringify(JSON.stringify(v ?? null))})`).then(JSON.parse);
console.log('carpeta', JSON.stringify(await down('folder'))); if (!tv) await down('mobile', true);
console.log('añadir', JSON.stringify(await down('add', { link: 'https://ad.test/1', url: SRV + 'lento.mkv', name: 'El faro: de Artà (2024).mkv', size: 0 })));
await js("location.hash='#/ajustes/descargas';0"); await wait(1200); shot('b1-bajando'); console.log('   ', JSON.stringify(await down('list')));
const got = await until('que termine', async () => { const x = (await down('list'))[0]; if (x.state === 'error') throw new Error(x.error); return x.state === 'lista' && x; }, 120000).catch(e => { console.log(e.message); return null; });
ok('se descarga: ' + JSON.stringify(got), got); await js("location.reload();0"); await wait(5000); await js("location.hash='#/ajustes/descargas';0"); await wait(2500); shot('b2-lista'); ok('sale en la lista tras reiniciar: ' + (await text('.dlrow')).replace(/\n+/g, ' | '), (await text('.dlrow')).includes('Lista para ver'));
if (got) {
  adb('shell', 'svc', 'wifi', 'disable'); if (!tv) adb('shell', 'svc', 'data', 'disable'); await wait(3000);
  await js("[...document.querySelectorAll('.dlrow button')].find(b=>b.textContent==='Ver').click();0"); const x = await until('verla sin conexión', moving, 25000).catch(e => { console.log(e.message); return null; }); await wait(3000); shot('b3-sin-conexion'); ok('se ve sin conexión: ' + x?.pos + ' de ' + x?.dur + ' s', x);
  ok('capítulos del archivo', await until('capítulos', () => js("document.querySelector('.pticks').childElementCount"), 8000).catch(() => 0));
  await js("document.querySelector('.player')?.close();0"); adb('shell', 'svc', 'wifi', 'enable'); if (!tv) adb('shell', 'svc', 'data', 'enable'); await wait(1500);
  console.log('borrar', JSON.stringify(await down('drop', got.id))); ok('se borra', !(await down('list')).length);
}
const bad = await down('add', { link: 'https://ad.test/9', url: SRV + 'v.mkv', name: 'enorme.mkv', size: 9e14 }); ok('avisa si no cabe: ' + bad.error, !!bad.error);
ok('sin errores de la interfaz ' + errors.join(' | '), !errors.length);
process.exit(process.exitCode || 0);
