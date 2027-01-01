// Reproduce un vídeo en un Android TV emulado y lo maneja con las teclas del mando.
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
await js(`import('/lib/player.js').then(m=>{m.play({url:'http://10.0.2.2:8000/v.mkv',title:'Prueba',heading:'Prueba de Nemo',logo:'',overview:'Un vídeo de prueba para comprobar el reproductor.',key:'prueba',info:{title:'Prueba',sub:'Película'},subtitles:[{url:'http://10.0.2.2:8000/es.srt',lang:'spa'}]});const f=window.__player;window.__player=s=>{window.S=s;f(s)};return 1})`);
const ok = (n, v) => { console.log((v ? 'BIEN  ' : 'MAL   ') + n); if (!v) process.exitCode = 1; };
let s = await until('que se mueva el vídeo', async () => { const x = await state(); if (x?.error) throw new Error(x.error); return x?.playing && x.pos > 1 && x; });
ok('se reproduce ' + s.w + 'x' + s.h + ' · ' + s.audio.length + ' audios · ' + s.text.length + ' subtítulos', s.audio.length === 2 && s.text.length === 1);
await wait(6000); shot('1-viendo');
await key('KEYCODE_DPAD_CENTER'); await wait(1500); shot('2-pausa'); s = await state(); ok('OK pausa', !s.playing);
ok('capítulos en la barra', await until('capítulos', () => js("document.querySelector('.pticks').childElementCount"), 8000).catch(() => 0));
await key('KEYCODE_DPAD_RIGHT', 'KEYCODE_DPAD_RIGHT', 'KEYCODE_DPAD_RIGHT'); await wait(7000); shot('3-vista-previa');
const before = s.pos; let pv = await state(); ok(`vista previa: el vídeo enseña ${pv.pos.toFixed(0)} s (estaba en ${before.toFixed(0)})`, pv.pos > before + 20 && !pv.playing && !pv.buffering && await js("document.querySelector('.player').classList.contains('live')"));
await key('KEYCODE_BACK'); await wait(2500); pv = await state(); ok(`Atrás vuelve a ${pv.pos.toFixed(0)} s`, Math.abs(pv.pos - before) < 2 && !pv.playing);
await key('KEYCODE_DPAD_RIGHT', 'KEYCODE_DPAD_RIGHT', 'KEYCODE_DPAD_RIGHT'); await wait(3000); await key('KEYCODE_DPAD_CENTER'); await wait(2500); s = await state(); ok(`OK salta de ${before.toFixed(0)} a ${s.pos.toFixed(0)} s`, s.pos > before + 20);
await key('KEYCODE_DPAD_DOWN'); await wait(1200); shot('4-panel'); ok('panel', (await text('.player')).includes('Reproducción'));
await key('KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_CENTER'); await wait(2000); s = await state(); ok('cambia de audio', s.audio[1]?.on); shot('5-audio');
await key('KEYCODE_BACK'); await wait(800); await key('KEYCODE_MEDIA_PLAY'); await wait(2500); s = await state(); ok('sigue tras el panel', s.playing);
await key('KEYCODE_BACK'); await wait(1500);
for (let i = 0; i < 2 && await js("!!document.querySelector('.player')"); i++) { await key('KEYCODE_BACK'); await wait(1500); }
ok('Atrás cierra', !(await js("!!document.querySelector('.player')"))); shot('6-vuelta');
await js('location.reload();0'); await wait(5000); await until('Seguir viendo', () => js("!!document.querySelector('.resume')"));
await js("window.KE=[];for(const n of ['keydown','keyup','click'])addEventListener(n,e=>KE.push([n,e.key,e.repeat,Math.round(e.timeStamp),document.activeElement.className]),true);document.querySelector('.resume .card').focus();0"); await wait(800);
adb('shell', 'input', 'keyevent', '--longpress', 'KEYCODE_DPAD_CENTER'); await wait(1200); shot('7-mantener');
console.log('teclas', await js('JSON.stringify(KE)')); ok('mantener OK abre el menú: ' + await text('.pop'), await js("!!document.querySelector('.pop')"));
await key('KEYCODE_BACK'); await wait(500); ok('Atrás cierra el menú', await js("!document.querySelector('.pop')&&!!document.querySelector('.resume')"));
adb('shell', 'input', 'keyevent', '--longpress', 'KEYCODE_DPAD_CENTER'); await wait(1200); for (let i = 0; i < 9 && !(await js("document.activeElement.innerText"))?.includes('Quitar de Inicio'); i++) { await key('KEYCODE_DPAD_DOWN'); await wait(400); } await key('KEYCODE_DPAD_CENTER'); await wait(800);
ok('quita de Inicio', await js("!document.querySelector('.resume')"));
// Series: recuerda el audio y pasa solo al siguiente episodio.
await js(`import('/lib/player.js').then(m=>{const ep=n=>({url:'http://10.0.2.2:8000/v.mkv?'+n,title:'Serie E'+n,heading:'Serie',episode:'T1 E'+n,series:true,key:'s:1:'+n,subtitles:[],info:{type:'series',id:'tmdb:77',title:'Serie',sub:'T1 E'+n},next:n<3?{auto:true,peek:async()=>({label:'T1 E'+(n+1)}),find:async()=>ep(n+1),open(){}}:null,onnext:x=>go(x)});const go=x=>{m.play(x);const f=window.__player;window.__player=s=>{window.S=s;f(s)}};window.S=null;localStorage['nemo.tracks']=JSON.stringify({'tmdb:77':{audio:{lang:'en',label:''},text:{lang:'es',label:''}}});window.go2=n=>go(ep(n));go(ep(1));return 1})`);
const inEp = n => async () => { if (!(await text('.pep')).includes('E' + n)) return 0; const x = await state(); return x?.playing && x.pos > 1 && x; };
s = await until('la serie', inEp(1)); await wait(2500); s = await state(); ok('recuerda audio y subtítulos', s.audio.find(a => a.on)?.lang.startsWith('en') && s.text.some(t => t.on));
const again2 = async () => { await js("document.querySelector('.player').close();0"); await until('que se cierre', () => js("!document.querySelector('.player')")); await wait(2500); await js(`localStorage.removeItem('nemo.progress');window.S=null;go2(2);0`); try { return await until('el 2 otra vez', inEp(2), 60000); } catch (e) { shot('fallo-reabrir'); console.log('estado', JSON.stringify(await state()), await text('.player'), errors.join(' | ')); throw e; } };
const card = c => js(`(b=>!b.hidden&&b.classList.contains('calm')===${c}&&b.innerText)(document.querySelector('.upnext'))`);
await js("NemoNative.player('seek',137,0);0"); ok('aviso con tiempo: ' + await until('el aviso', () => card(true)), true); shot('8-antes');
const running = () => state().then(x => x?.playing && !x.buffering && x.pos > 137); await until('que siga tras el salto', running); await wait(400);
await key('KEYCODE_DPAD_CENTER'); await until('la pausa', () => state().then(x => x && !x.playing && !x.buffering)); ok('OK pausa sin saltar', (await text('.pep')).includes('E1')); await key('KEYCODE_DPAD_CENTER'); await until('que siga', running);
await js("NemoNative.player('seek',160,0);0"); await until('el aviso final', () => card(false)); await wait(500); shot('8-siguiente');
await key('KEYCODE_DPAD_CENTER'); s = await until('el episodio 2', inEp(2)); ok('OK pasa al episodio 2, desde el principio (' + s.pos.toFixed(0) + ' s)', s.pos < 30);
await wait(2500); await js("NemoNative.player('seek',137,0);0"); await until('el aviso', () => card(true)); await key('KEYCODE_BACK'); await wait(700); ok('Atrás quita el aviso y sigue el vídeo', !(await card(true)) && await js("!!document.querySelector('.player')"));
await again2(); await js("NemoNative.player('seek',137,0);0"); await until('el aviso', () => card(true)); await key('KEYCODE_DPAD_UP'); s = await until('arriba pasa al 3', inEp(3)); ok('▲ pasa al siguiente', true); await again2();
await key('KEYCODE_DPAD_RIGHT'); await wait(2500); await key('KEYCODE_DPAD_RIGHT'); await wait(2000); shot('9-previa'); await key('KEYCODE_BACK'); ok('tras la vista previa sigue reproduciendo', await until('que siga', () => state().then(x => x?.playing && !x.buffering && x.pos < 40)));
await wait(1000); await key('KEYCODE_DPAD_UP'); await wait(300); if (!(await js("document.querySelector('.picked')?.ariaLabel"))) { await key('KEYCODE_DPAD_UP'); await wait(400); } ok('▲ elige: ' + await js("document.querySelector('.picked')?.ariaLabel"), await js("document.querySelector('.picked')?.ariaLabel==='Siguiente episodio'")); shot('9-fila');
await key('KEYCODE_DPAD_RIGHT'); await wait(400); await key('KEYCODE_DPAD_CENTER'); await wait(300); await key('KEYCODE_DPAD_LEFT', 'KEYCODE_DPAD_LEFT'); await wait(500); shot('9-volumen'); ok('volumen con el mando: ' + await text('.pvbar'), (await text('.pvbar')).includes('90'));
await key('KEYCODE_DPAD_CENTER'); await wait(200); await key('KEYCODE_DPAD_LEFT'); await wait(300); await key('KEYCODE_DPAD_CENTER'); s = await until('el botón pasa al 3', inEp(3)); ok('el botón pasa al siguiente episodio', true); await again2();
await js("window.LOG=[];const f0=window.__player;window.__player=s=>{LOG.push([Math.round(s.pos),s.dur|0,s.playing,s.buffering,s.ended,s.error]);f0(s)};NemoNative.player('seek',176,0);0"); s = await until('el episodio 3', inEp(3)).catch(async e => { shot('fallo-3'); console.log('MAL   al acabar', JSON.stringify(await state()), 'reproductor:', await text('.player'), 'aviso:', await text('#toast'), 'registro:', await js('JSON.stringify(LOG.slice(-14))'), 'errores:', errors.join(' | ')); throw e; }); ok('al acabar pasa solo al 3', s.pos < 30); await wait(2500); s = await state(); ok('sigue con el mismo audio', s.audio.find(a => a.on)?.lang.startsWith('en')); shot('9-solo');
await js("NemoNative.player('seek',176,0);0"); ok('el último cierra', await until('que cierre', () => js("!document.querySelector('.player')")));
// Recibe un vídeo de otro Nemo: la tele se busca a sí misma en la red y se lo manda por el mismo camino que un móvil.
await wait(3500); await js("window.L=[];window.CS=[];window.__castList=l=>{L=l};window.__castState=s=>CS.push(s);NemoNative.castFind();0");
const me = await until('verse en la red', () => js("L.find(d=>d.kind==='Nemo')"), 30000).catch(e => { console.log(e.message); return null; }); ok('se anuncia en la red: ' + me?.name, me);
if (me) {
  await js(`NemoNative.castStop();NemoNative.castPlay(${JSON.stringify(me.id)},JSON.stringify({url:'http://10.0.2.2:8000/v.mkv',pos:30,title:'Desde el móvil',heading:'Desde el móvil',key:'x',info:{title:'Desde el móvil',sub:'Película'},subtitles:[]}));0`);
  s = await until('que reproduzca lo enviado', () => js("(s=>s?.error?(()=>{throw new Error(s.error)})():s?.playing&&s.pos>31&&s)(CS.at(-1))")); ok('reproduce lo enviado desde donde iba (' + s.pos.toFixed(0) + ' s, ' + s.audio.length + ' audios)', s.pos < 60 && s.audio.length === 2); shot('9-enviado');
  await js("NemoNative.castCmd('pause',0,0);0"); ok('se pausa desde fuera', await until('la pausa', () => js("(s=>s&&!s.playing&&!s.buffering)(CS.at(-1))")));
  await js("NemoNative.castCmd('seek',90,0);0"); ok('salta desde fuera', await until('el salto', () => js("(s=>s&&Math.abs(s.pos-90)<4)(CS.at(-1))")));
  await js("NemoNative.castCmd('stop',0,0);0"); ok('se para desde fuera', await until('que cierre', () => js("!document.querySelector('.player')")));
}
ok('sin errores de la interfaz ' + errors.join(' | '), !errors.length);
// Atrás muchas veces no cierra la app: pregunta. Solo sale con «Sí».
await js("location.hash='#/ajustes';0"); await wait(1500); adb('shell', 'input keyevent 4 4 4 4 4 4 4 4 4 4'); await wait(900);
ok('Atrás 10 veces pregunta y no cierra: ' + await text('.pop'), (await text('.pop')).includes('salir de Nemo') && adb('shell', 'dumpsys', 'window').toString().match(/mCurrentFocus=.*/)?.[0].includes('app.nemo.tv')); shot('10-salir');
await key('KEYCODE_DPAD_CENTER'); await wait(600); ok('«No» la deja abierta', await js("!document.querySelector('.pop')"));
await key('KEYCODE_BACK'); await wait(600); await key('KEYCODE_DPAD_DOWN', 'KEYCODE_DPAD_CENTER'); await wait(2500); ok('«Sí» la cierra', !adb('shell', 'dumpsys', 'window').toString().match(/mCurrentFocus=.*/)?.[0].includes('app.nemo.tv'));
process.exit();
