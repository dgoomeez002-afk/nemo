// Sirve un vídeo con trozos (Range), como hacen los enlaces de verdad.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
const file = process.argv[2], size = statSync(file).size;
createServer((q, r) => {
  if (q.url.endsWith('.srt')) { r.writeHead(200, { 'Content-Type': 'text/plain' }); return r.end('1\n00:00:00,000 --> 00:05:00,000\nSubtítulo del addon\n'); }
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, b = Math.min(size - 1, m && m[2] ? +m[2] : size - 1);
  if (a >= size) { r.writeHead(416, { 'Content-Range': `bytes */${size}` }); return r.end(); }
  r.writeHead(m ? 206 : 200, { 'Content-Type': 'video/x-matroska', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1, ...(m && { 'Content-Range': `bytes ${a}-${b}/${size}` }) });
  const f = createReadStream(file, { start: a, end: b, highWaterMark: 1 << 18 }).on('error', () => r.destroy());
  if (q.url.includes('lento')) f.on('data', () => { f.pause(); setTimeout(() => f.resume(), 60); }); // para ver el avance de una descarga
  f.pipe(r);
}).listen(8000);
