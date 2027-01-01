// Abre Nemo en un móvil Android emulado: interfaz táctil, giro al ver un vídeo y teclado para escribir.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 26 }), wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 40000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await f(); if (last) return last; } catch (e) { last = e.message; } await wait(500); } throw new Error('No llega: ' + what + ' (' + JSON.stringify(last) + ')'); };
mkdirSync('capturas', { recursive: true }); const shot = n => writeFileSync(`capturas/${n}.png`, adb('exec-out', 'screencap', '-p'));
// El inicio de este emulador se bloquea y se queda con los toques: se cierra, y se espera a que Nemo esté delante.
await wait(8000);
adb('shell', 'am', 'start', '-W', '-n', 'app.nemo.tv/.MainActivity');
const page = await until('la interfaz', async () => { adb('forward', 'tcp:9222', 'localabstract:webview_devtools_remote_' + adb('shell', 'pidof', 'app.nemo.tv').toString().trim()); return (await (await fetch('http://127.0.0.1:9222/json')).json()).find(p => p.url.includes('appassets')); }, 120000);
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const w4 = new Map(), errors = []; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) w4.get(d.id)?.(d); else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise(r => { w4.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async e => { const r = (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const ok = (n, v) => { console.log((v ? 'BIEN  ' : 'MAL   ') + n); if (!v) process.exitCode = 1; };
const tap = async sel => { const [x, y] = JSON.parse(await js(`(e=>{e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return JSON.stringify([(r.x+r.width/2)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio])})(${sel})`)); const top = TOP; adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y + top))); await wait(900); };
const front = () => adb('shell', 'dumpsys', 'window').toString().match(/mCurrentFocus=.*/)?.[0] || '';
await until('que Nemo esté delante', async () => { if (front().includes('app.nemo.tv')) return 1; adb('shell', 'am', 'force-stop', 'com.android.launcher3'); adb('shell', 'am', 'start', '-n', 'app.nemo.tv/.MainActivity'); await wait(4000); return 0; }, 90000);
await send('Runtime.enable'); await until('la app', () => js("!!document.querySelector('nav')")); await wait(3000);
// Alto de la barra de estado, para tocar donde toca.
const real = +/(\d+)x(\d+)/.exec(adb('shell', 'wm', 'size').toString())[2]; let TOP = +(/statusBars.*?frame=\[0,0\]\[\d+,(\d+)\]/.exec(adb('shell', 'dumpsys', 'window').toString())?.[1] || 0) || Math.round(24 * await js('devicePixelRatio'));
console.log('WebView', await js('navigator.userAgent'), 'ancho', await js('innerWidth'), 'alto', await js('innerHeight'), 'pantalla', real, 'barra', TOP);
ok('sabe que es un móvil', await js("NemoNative.phone()&&!document.documentElement.classList.contains('tv')&&!document.documentElement.classList.contains('tele')"));
ok('escala de móvil (' + await js('innerWidth') + ' puntos)', await js('innerWidth>320&&innerWidth<520'));
ok('nada se sale por los lados', await js('document.documentElement.scrollWidth<=innerWidth')); shot('0-inicio');
await js("location.hash='#/ajustes/personalizacion';0"); await until('ajustes', () => js("!!document.querySelector('.panel .lin')")); await js("[...document.querySelectorAll('.panel .lin')].find(b=>b.innerText.startsWith('Tamaño')).click();0"); await until('los tamaños', () => js("[...document.querySelectorAll('button')].some(b=>b.innerText==='Pequeño')"));
for (const [t, n] of [['Pequeño', 458], ['Grande', 343], ['Normal', 412]]) { await js(`[...document.querySelectorAll('button')].find(b=>b.innerText==='${t}').click();0`); await wait(1500); const [i, d] = JSON.parse(await js('JSON.stringify([innerWidth,document.documentElement.scrollWidth])')); ok(`tamaño ${t}: ${i} puntos, contenido ${d}`, Math.abs(i - n) < 8 && d <= i + 1); }
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(700); ok('Atrás cierra el panel', await js("!document.querySelector('.drawer')")); await js("location.hash='#/ajustes/conectores';0"); await until('ajustes', () => js("!!document.querySelector('[data-acc=ad]')")); await wait(800); shot('1-claves'); await js("document.querySelector('[data-acc=ad]').click();0"); await wait(400);
ok('botón de AllDebrid', await js("document.querySelector('.drawer').innerText.includes('Conectar AllDebrid')")); adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(700); await js("document.querySelector('[data-acc=tm]').click();0"); await wait(400); shot('1-conectar');
ok('botones de TMDB', await js("['Conseguir mi clave de TMDB','Pegar la clave copiada'].every(t=>document.querySelector('.drawer').innerText.includes(t))"));
await js("import('/lib/update.js').then(m=>{m.close();return 1})"); await wait(500); // el aviso de versión nueva taparía el toque
await tap("document.querySelector('input[aria-label=\"Clave de TMDB\"]')"); await wait(1500); adb('shell', 'input', 'text', 'hola123'); await wait(1000); shot('2-teclado');
console.log('foco', await js("document.activeElement.tagName+' '+(document.activeElement.getAttribute('aria-label')||'')+' '+document.hasFocus()"), /mCurrentFocus=.*/.exec(adb('shell', 'dumpsys', 'window').toString())?.[0]);
ok('se puede escribir', await js("document.querySelector('input[aria-label=\"Clave de TMDB\"]').value==='hola123'"));
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(800);
ok('leer lo copiado no falla', typeof await js('NemoNative.clip()') === 'string');
await js("document.querySelector('.drawer .dclose')?.click();0"); await wait(500);
await js(`window.S=null;import('/lib/player.js').then(m=>{m.play({url:'http://10.0.2.2:8000/v.mkv',title:'Prueba',heading:'Prueba de Nemo',logo:'',overview:'',key:'prueba',info:{title:'Prueba',sub:'Película'},subtitles:[]});const f=window.__player;window.__player=s=>{window.S=s;f(s)};return 1})`);
let s = await until('que se mueva el vídeo', () => js('S?.error?(()=>{throw new Error(S.error)})():S?.playing&&S.pos>2&&S')); ok(`se reproduce con el motor de Android ${s.w}x${s.h} · ${s.audio.length} audios`, s.audio.length === 2);
await until('que gire', () => js('innerWidth>innerHeight')); ok('gira a apaisado', true); await wait(5000); shot('3-viendo');
TOP = 0; adb('shell', 'input', 'tap', '1200', '400'); await wait(1000); shot('4-mandos');
ok('mandos y botón de enviar', await js("!!document.querySelector('.player.show')&&!!document.querySelector('[aria-label=\"Ver en otra pantalla\"]')"));
await js("document.querySelector('[aria-label=\"Ver en otra pantalla\"]').click();0"); await wait(3500); shot('5-enviar'); ok('busca en la red', await js("!!document.querySelector('.castpop')"));
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(900); ok('Atrás cierra la lista, no el vídeo', await js("!document.querySelector('.castpop')&&!!document.querySelector('.player')"));
await js("document.querySelector('.player').close();0"); await until('volver a vertical', () => js('innerHeight>innerWidth')); ok('vuelve a vertical', true); await wait(1200); shot('6-vuelta');
adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await wait(2500); adb('shell', 'am', 'start', '-n', 'app.nemo.tv/.MainActivity'); await wait(2500); ok('sigue viva al volver', await js("!!document.querySelector('nav')"));
ok('sin errores de la interfaz ' + errors.join(' | '), !errors.length); process.exit();
