// Prepara la carpeta ffmpeg/ que va dentro del programa. Windows: compilación LGPL de BtbN, con su huella fijada. Mac: se compila en motor-mac.sh.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const URL_ = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-11-30-12-45/ffmpeg-n8.1.3-1018-g945159fc5b-win64-lgpl-shared-8.1.zip', SHA = 'ee25bbe9f737686b2184ff119cada3f3db3371e73d9a5839c63feaee84537d4e';
if (process.platform !== 'win32') process.exit(0);
const b = Buffer.from(await (await fetch(URL_)).arrayBuffer()); if (createHash('sha256').update(b).digest('hex') !== SHA) throw new Error('La huella de FFmpeg no coincide');
fs.rmSync('ffmpeg', { recursive: true, force: true }); fs.mkdirSync('ffmpeg'); fs.mkdirSync('tmp-ff', { recursive: true }); fs.writeFileSync('tmp-ff/f.zip', b); execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', 'f.zip'], { cwd: 'tmp-ff' });
const root = path.join('tmp-ff', fs.readdirSync('tmp-ff').find(n => n.startsWith('ffmpeg-')));
for (const n of fs.readdirSync(path.join(root, 'bin'))) if (n !== 'ffplay.exe') fs.copyFileSync(path.join(root, 'bin', n), path.join('ffmpeg', n));
fs.copyFileSync(path.join(root, 'LICENSE.txt'), 'ffmpeg/LICENSE.txt'); fs.writeFileSync('ffmpeg/ORIGEN.txt', 'FFmpeg (https://ffmpeg.org), licencia LGPL 2.1 o posterior.\nCompilación: ' + URL_ + '\n'); fs.rmSync('tmp-ff', { recursive: true });
console.log(fs.readdirSync('ffmpeg').join(' '));
