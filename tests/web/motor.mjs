// El motor del navegador en un navegador de verdad: node tests/web/motor.mjs <chrome|msedge> <carpeta de vídeos>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { chromium } from 'playwright-core';
const [, , channel, dir] = process.argv, MIME = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.webmanifest': 'application/json' }; let bad = 0;
const ok = (n, v, x = '') => { console.log((v ? 'BIEN  ' : 'MAL   ') + channel + ': ' + n, x); if (!v) bad++; };
const serve = (root, port, cors) => http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const n = fs.statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = m && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  r.writeHead(m ? 206 : 200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${a}-${b}/${n}` } : {}), ...(cors ? { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': '*' } : {}) });
  const s = fs.createReadStream(f, { start: a, end: b }); s.pipe(r); r.on('close', () => s.destroy()); r.on('error', () => {});
}).listen(port, '127.0.0.1');
serve('web', 7171, false); serve(dir, 7199, true);
const b = await chromium.launch({ channel, args: ['--autoplay-policy=no-user-gesture-required'] }), p = await (await b.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 720 } })).newPage(), logs = [];
p.on('pageerror', e => logs.push(String(e))); p.on('console', m => { if (['warning', 'error'].includes(m.type())) logs.push(m.text().slice(0, 400)); });
await p.goto('http://127.0.0.1:7171/#/lista'); await p.waitForTimeout(800);
console.log('versión', b.version(), JSON.stringify(await p.evaluate(async () => { const t = async (n, r, bit) => (await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', numberOfChannels: n, sampleRate: r, bitrate: bit }).catch(e => ({ supported: String(e) }))).supported; return { aac2: await t(2, 48000, 192000), aac6: await t(6, 48000, 384000), hevc: MediaSource.isTypeSupported('video/mp4; codecs="hvc1.2.4.L120.B0"') }; })));
const V = "document.querySelector('.player video')";
const hear = () => p.evaluate(async () => { const v = document.querySelector('.player video'); window.AC ||= new AudioContext(); await AC.resume(); if (!v.an) { const s = AC.createMediaElementSource(v); v.an = AC.createAnalyser(); v.an.fftSize = 8192; s.connect(v.an); v.an.connect(AC.destination); } await new Promise(r => setTimeout(r, 1500)); const d = new Uint8Array(v.an.frequencyBinCount); v.an.getByteFrequencyData(d); let m = 0; d.forEach((x, i) => { if (x > d[m]) m = i; }); return [Math.round(m * AC.sampleRate / 8192), d[m], v.webkitAudioDecodedByteCount]; });
async function play(f) {
  await p.evaluate(async u => { document.querySelector('.player')?.close(); const m = await import('/lib/player.js'); m.play({ url: u, title: 'Prueba', key: '', info: {} }); }, 'http://127.0.0.1:7199/' + f);
  for (let i = 0; i < 100; i++) { if (await p.evaluate(`(${V}?.readyState>2&&${V}.currentTime>1)||!!document.querySelector('.problem:not([hidden])')`)) break; await p.waitForTimeout(200); }
  return p.evaluate(`[${V}?.currentTime,${V}?.videoWidth,${V}?.src.slice(0,5),document.querySelector('.problem:not([hidden])')?.innerText.slice(0,60)]`);
}
for (const [f, name, hz] of [['m1.mkv', 'MKV con DTS', 880], ['s51.mkv', 'Dolby Digital+ 5.1', 440], ['m2.mkv', 'HEVC con Dolby Digital+', 440]]) {
  const r = await play(f); if (f === 'm2.mkv' && r[3]) { console.log('  sin HEVC en este equipo', JSON.stringify(r)); continue; }
  const s = r[3] ? [0, 0] : await hear(); ok(`${name} suena`, Math.abs(s[0] - hz) < 25 && s[1] > 60, JSON.stringify([r, s, logs.splice(0)]));
  if (f !== 'm1.mkv') continue;
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(500);
  for (const [n, h] of [['Francés', 220], ['Inglés', 440]]) { await p.locator('.pitem', { hasText: n }).first().click(); await p.waitForTimeout(5000); const x = await hear(); ok(`cambia a ${n}`, Math.abs(x[0] - h) < 25 && x[1] > 60, JSON.stringify([x, logs.splice(0)])); }
}
await b.close(); process.exit(bad ? 1 : 0);
