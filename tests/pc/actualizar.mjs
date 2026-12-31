// Abre un Nemo-PC.exe antiguo, pulsa actualizar y comprueba que se cierra y se abre el nuevo.
import { spawn, execSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
const [exe, to, then = exe] = process.argv.slice(2), dir = path.dirname(exe), wait = ms => new Promise(r => setTimeout(r, ms));
const ps = () => execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process | ? { $_.Name -like \'Nemo*\' } | % { \'\' + $_.ProcessId + \' < \' + $_.ParentProcessId + \' \' + $_.ExecutablePath + \' \' + $(if ($_.CommandLine -match \'--type=(\\S+)\') { $matches[1] } else { \'principal\' }) }"').toString().trim();
const files = () => readdirSync(dir).map(f => f + ' ' + statSync(path.join(dir, f)).size).join(' | ');
async function cdp(tries = 60) {
  for (let i = 0; i < tries; i++) { try { const p = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(x => x.url.startsWith('nemo://')); if (p) { const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); let id = 0; const w = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); w.get(d.id)?.(d.result?.result?.value ?? d.result); };
    return e => Promise.race([new Promise(r => { w.set(++id, r); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: e, awaitPromise: true, returnByValue: true } })); }), wait(5000).then(() => 'sin respuesta')]); } } catch { /* aún no */ } await wait(1000); }
  throw new Error('Nemo no abre');
}
spawn(exe, ['--remote-debugging-port=9333'], { detached: true, stdio: 'ignore' }).unref();
const js = await cdp(); await wait(3000);
console.log('ANTES versión', await js('NemoNative.version()')); console.log(ps()); console.log(files());
const [size] = [statSync(exe).size];
await js(`window.U=[];addEventListener('message',e=>{if(e.data&&e.data.nemoUpdate)U.push(e.data.nemoUpdate)});NemoNative.update('${to}');0`);
const start = Date.now(); let last = '';
while (Date.now() - start < 150000) {
  await wait(3000); let u = ''; try { u = JSON.stringify(await js('U.slice(-1)')); } catch { u = 'cerrada'; }
  const now = u + '\n' + ps() + '\n' + files(); if (now !== last) console.log(`--- ${Math.round((Date.now() - start) / 1000)} s ${now}`); last = now;
}
const alive = ps(); console.log('AL FINAL\n' + (alive || 'ningún Nemo abierto'));
execSync('powershell -NoProfile -Command "Get-Process Nemo* -ErrorAction SilentlyContinue | Stop-Process -Force"'); await wait(3000);
spawn(then, ['--remote-debugging-port=9333'], { detached: true, stdio: 'ignore' }).unref();
const v = await (await cdp())('NemoNative.version()'); console.log('Versión del archivo ahora:', v); await wait(6000);
console.log('archivos', files()); const ok = alive && 'v' + v === to; console.log(ok ? 'BIEN  se actualiza y se vuelve a abrir' : 'MAL   ' + (alive ? 'no cambia de versión' : 'no se vuelve a abrir')); process.exit(ok ? 0 : 1);
