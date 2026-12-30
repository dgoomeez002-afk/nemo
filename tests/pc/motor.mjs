// Abre Nemo y reproduce vídeos que Chromium no sabe leer por su cuenta. Uso: motor.mjs <programa> [argumentos] -- carpeta con vídeos
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const cut = process.argv.indexOf('--'), [exe, ...args] = process.argv.slice(2, cut), dir = process.argv[cut + 1], wait = ms => new Promise(r => setTimeout(r, ms)); let hits = 0, sent = 0;
createServer((q, r) => { const f = path.join(dir, path.basename(new URL(q.url, 'http://x').pathname)); let size; try { size = statSync(f).size; } catch { r.writeHead(404); return r.end(); }
  hits++; const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = Math.min(size - 1, m && m[2] ? +m[2] : size - 1); if (a >= size) { r.writeHead(416); return r.end(); }
  r.writeHead(m ? 206 : 200, { 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, 'Content-Type': 'application/octet-stream', ...(m && { 'Content-Range': `bytes ${a}-${b}/${size}` }) }); const s = createReadStream(f, { start: a, end: b }); s.on('data', d => { sent += d.length; }); s.on('error', () => r.destroy()); r.on('close', () => s.destroy()); s.pipe(r); }).listen(8123, '127.0.0.1');
const app = spawn(exe, [...args, '--remote-debugging-port=9444'], { stdio: process.env.VER ? 'inherit' : 'ignore', detached: true });
let ws, id = 0; const w = new Map(), bad = [];
for (let i = 0; i < 90 && !ws; i++) { await wait(1000); try { const p = (await (await fetch('http://127.0.0.1:9444/json')).json()).find(x => x.url.startsWith('nemo://')); if (p) { ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); } } catch { /* aún no */ } }
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) w.get(d.id)?.(d); else if (d.method === 'Runtime.exceptionThrown') bad.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') bad.push(d.params.args.map(a => a.value).join(' ')); };
const send = (method, params = {}) => new Promise(r => { w.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async e => { const r = (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true })).result; if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r?.result?.value; };
await send('Runtime.enable'); await wait(1500);
const ok = (n, v) => { console.log((v ? 'BIEN  ' : 'MAL   ') + n); if (!v) process.exitCode = 1; };
const until = async (e, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await js(e).catch(x => { throw x; }); if (v) return v; await wait(200); } return false; };
const shot = async n => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); writeFileSync(path.join(dir, n + '.jpg'), Buffer.from(r.result.data, 'base64')); };
const V = "document.querySelector('.player video')", key = k => js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'${k}',bubbles:true}));0`);
const play = (f, extra = '') => js(`import('/lib/player.js').then(m=>{m.play({url:'http://127.0.0.1:8123/${f}',title:'${f}',heading:'${f}',key:'k${f}',skips:[],subtitles:[],info:{title:'x',sub:'x'},quality:''${extra}});return 1})`);
// Medida real del sonido: volumen de lo que está saliendo.
const loud = () => js(`(async()=>{const v=${V};window.AC||=new AudioContext();if(!v._a){v._a=AC.createAnalyser();const s=AC.createMediaElementSource(v);s.connect(v._a);v._a.connect(AC.destination)}await AC.resume();await new Promise(r=>setTimeout(r,900));const b=new Float32Array(v._a.fftSize);v._a.getFloatTimeDomainData(b);const f=new Float32Array(v._a.frequencyBinCount);v._a.getFloatFrequencyData(f);let p=0;f.forEach((x,i)=>{if(x>f[p])p=i});return [Math.max(...b.map(Math.abs)),Math.round(p*AC.sampleRate/v._a.fftSize)]})()`);
const paint = () => js(`(()=>{const v=${V},c=document.createElement('canvas');c.width=32;c.height=18;const g=c.getContext('2d');g.drawImage(v,0,0,32,18);const d=g.getImageData(0,0,32,18).data;let lo=255,hi=0;for(let i=0;i<d.length;i+=4){const y=(d[i]+d[i+1]+d[i+2])/3;lo=Math.min(lo,y);hi=Math.max(hi,y)}return Math.round(hi-lo)})()`);

console.log('versión', await js('NemoNative.version()'), 'HEVC directo', await js(`MediaSource.isTypeSupported('video/mp4; codecs="hvc1.2.4.L153.B0"')`));
let t0 = Date.now(); await play('m1.mkv'); ok('MKV con DTS empieza', await until(V + '?.currentTime>1')); console.log('  tarda', ((Date.now() - t0) / 1000).toFixed(1), 's');
let a = await loud(); ok(`se oye el DTS en español (volumen ${a[0].toFixed(2)}, ${a[1]} Hz)`, a[0] > .01 && Math.abs(a[1] - 880) < 60); ok('se ve la imagen', await paint() > 60);
console.log('  etiquetas', await js("[...document.querySelectorAll('.badges span')].map(x=>x.innerText).join(' | ')"));
await key('ArrowDown'); await wait(500); console.log('  panel', (await js("[...document.querySelectorAll('.pcols section')].slice(0,2).map(x=>x.innerText.replace(/\\n/g,' ')).join(' || ')"))); await shot('m-panel');
await js("[...document.querySelectorAll('.pitem')].find(b=>b.innerText.startsWith('Francés')).click();0"); await wait(700); await until(V + '.readyState>2&&!document.querySelector(".pwait.on")'); await wait(700); a = await loud(); ok(`cambia a TrueHD en francés (${a[1]} Hz)`, a[0] > .01 && Math.abs(a[1] - 220) < 50);
await js("[...document.querySelectorAll('.pitem')].filter(b=>b.dataset.id==='t0')[0].click();0"); await wait(2500); await key('Escape'); await wait(300); const pos0 = await js(V + '.currentTime'); console.log('  en', pos0); ok('subtítulos de dentro', await until(`document.querySelector('.psub').textContent==='Línea '+Math.floor(${V}.currentTime/4)`, 8000)); await shot('m-subs');
t0 = Date.now(); await js("(r=>{const e=t=>document.querySelector('.prail').dispatchEvent(new PointerEvent(t,{clientX:r.left+r.width*75/180,clientY:r.top+3,pointerId:1,bubbles:true}));document.querySelector('.prail').setPointerCapture=()=>{};document.querySelector('.prail').hasPointerCapture=()=>true;e('pointerdown');e('pointerup')})(document.querySelector('.prail').getBoundingClientRect());0");
ok('salta a 1:15', await until(`Math.abs(${V}.currentTime-75)<6&&${V}.readyState>2&&!${V}.paused&&${V}.currentTime>75.3`)); console.log('  tarda', ((Date.now() - t0) / 1000).toFixed(1), 's, en', await js(V + '.currentTime')); ok('subtítulo de ese punto', await until(`document.querySelector('.psub').textContent==='Línea '+Math.floor(${V}.currentTime/4)`, 3000)); a = await loud(); ok(`sigue el francés tras saltar (${a[1]} Hz)`, Math.abs(a[1] - 220) < 50);
const h0 = hits; await js(`${V}.currentTime+=5;0`); await wait(600); await key('ArrowRight'); await wait(3500); ok('miniaturas ' + await js("document.querySelectorAll('.pstrip img').length"), await js("document.querySelectorAll('.pstrip img').length") > 0); await shot('m-mini'); await key('Escape');
const s1 = sent; await wait(6000); console.log(`  descarga con el búfer lleno: ${((sent - s1) / 1e6 / 6).toFixed(1)} MB/s; búfer ${await js(`(b=>b.length?(b.end(b.length-1)-${V}.currentTime).toFixed(0):0)(${V}.buffered)`)} s`);
await js("document.querySelector('.player').close();0"); await wait(1500);
const left = () => { try { return execSync(process.platform === 'win32' ? 'tasklist /FI "IMAGENAME eq ffmpeg.exe" /NH' : 'pgrep -c -x ffmpeg || true').toString().trim(); } catch { return '0'; } }; const n = left(); ok('al cerrar no queda nada abierto (' + n.slice(0, 40) + ')', !/ffmpeg\.exe/.test(n) && (process.platform === 'win32' || n === '0'));
for (const [f, name] of [['m2.mkv', 'HEVC 10 bits con Dolby Digital+'], ['m3.avi', 'AVI MPEG-4']]) {
  t0 = Date.now(); await play(f); const go = await until(V + '?.currentTime>1.5', 45000); ok(name + ' se reproduce', go); console.log('  tarda', ((Date.now() - t0) / 1000).toFixed(1), 's'); if (go) { a = await loud(); ok(`  se oye (${a[1]} Hz) y se ve`, a[0] > .01 && await paint() > 60); }
  if (f === 'm3.avi') { await js("(r=>{const p=document.querySelector('.prail');p.setPointerCapture=()=>{};p.hasPointerCapture=()=>true;for(const t of ['pointerdown','pointerup'])p.dispatchEvent(new PointerEvent(t,{clientX:r.left+r.width*.93,clientY:r.top+3,pointerId:1,bubbles:true}))})(document.querySelector('.prail').getBoundingClientRect());0"); ok('al llegar al final se cierra solo', await until("!document.querySelector('.player')", 30000)); }
  await js("document.querySelector('.player')?.close();0"); await wait(800);
}
await play('noexiste.mkv'); ok('un enlace roto avisa', await until("document.querySelector('.problem')&&!document.querySelector('.problem').hidden", 45000)); console.log('  ', (await js("document.querySelector('.problem').innerText")).replace(/\n+/g, ' | '));
ok('sin errores ' + bad.join(' ## ').slice(0, 600), !bad.length);
try { process.platform === 'win32' ? execSync('taskkill /F /T /PID ' + app.pid) : process.kill(-app.pid, 'SIGKILL'); } catch { /* ya cerrado */ } process.exit();
