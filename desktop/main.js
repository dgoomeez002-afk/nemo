import { app, BrowserWindow, dialog, Menu, Tray, ipcMain, nativeImage, net, protocol, shell } from 'electron';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as media from './media.js';
import { downloads, serve } from './down.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(HERE, 'web'), smoke = process.argv.includes('--smoke');
const isWeb = u => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };
protocol.registerSchemesAsPrivileged([{ scheme: 'nemo', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.commandLine.appendSwitch('disable-features', 'AutoupgradeMixedContent'); // vídeos http de tu red local
// Ajustes del programa: se leen antes de abrir la ventana.
const PREFS = path.join(app.getPath('userData'), 'programa.json'); let prefs = {}; try { prefs = JSON.parse(readFileSync(PREFS, 'utf8')) || {}; } catch { /* primera vez */ }
if (prefs.gl) app.commandLine.appendSwitch('use-angle', 'gl');
if (!app.requestSingleInstanceLock()) app.quit();

const mine = e => { if (!e.senderFrame?.url.startsWith('nemo://app/')) throw new Error('Origen no permitido'); };
ipcMain.handle('http', async (e, { method, url, headers, body }) => {
  mine(e);
  if (!isWeb(url) || !['GET', 'POST', 'PUT', 'DELETE'].includes(method)) return { status: 0, text: '' };
  try {
    const r = await net.fetch(url, { method, headers: JSON.parse(headers), body: method === 'POST' || method === 'PUT' ? body : undefined, credentials: 'omit', signal: AbortSignal.timeout(20000) });
    return { status: r.status, text: await r.text() };
  } catch { return { status: 0, text: '' }; }
});
ipcMain.handle('bytes', async (e, { url, start, length, headers }) => {
  mine(e); if (!isWeb(url) || !(start >= 0) || !(length > 0 && length <= 1 << 20)) return { status: 0, text: '' };
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
  try {
    const r = await net.fetch(url, { headers: { ...JSON.parse(headers), Range: `bytes=${start}-${start + length - 1}` }, credentials: 'omit', signal: stop.signal });
    if (r.status !== 206) { stop.abort(); return { status: 0, text: '' }; }
    return { status: 206, text: Buffer.from(await r.arrayBuffer()).toString('base64') };
  } catch { return { status: 0, text: '' }; } finally { clearTimeout(t); }
});
// Motor propio (media.js).
ipcMain.handle('media-probe', async (e, url, headers) => { mine(e); try { return await media.probe(url, headers); } catch (x) { return { error: String(x.message) }; } });
ipcMain.handle('media-open', async (e, o) => { mine(e); try { return await media.open(o, (id, cues) => { if (!e.sender.isDestroyed()) e.sender.send('cues', id, cues); }); } catch (x) { return { error: String(x.message) }; } });
ipcMain.handle('media-close', (e, id) => { mine(e); media.close(id); });
ipcMain.handle('media-frame', async (e, { url, second, headers }) => { mine(e); try { return { status: 200, text: await media.frame(url, second, headers) }; } catch { return { status: 0, text: '' }; } });
app.on('will-quit', media.closeAll);
// Descargas. La carpeta es Vídeos › Nemo mientras no se elija otra.
const DOWN = /^nemo:\/\/app\/__down\/([0-9a-f-]{36})$/, folder = () => prefs.dir || path.join(app.getPath('videos'), 'Nemo');
const down = downloads({ file: path.join(app.getPath('userData'), 'descargas.json'), dir: folder, fetch: (...a) => net.fetch(...a), trash: f => shell.trashItem(f), tell: l => { if (win && !win.isDestroyed()) { win.webContents.send('down', l); const on = l.filter(x => x.state === 'baja' && x.size); win.setProgressBar(on.length ? on.reduce((a, x) => a + x.done, 0) / on.reduce((a, x) => a + x.size, 0) : -1); } } });
media.setLocal(url => down.path(DOWN.exec(url)?.[1])); app.on('will-quit', down.close);
ipcMain.handle('down', async (e, what, v) => {
  mine(e);
  if (what === 'list') return down.list(); if (what === 'folder') return folder();
  if (what === 'add') { try { return { id: await down.add(v) }; } catch (x) { return { error: /EACCES|EPERM|EROFS|ENOENT/.test(x.code || '') ? 'No se puede escribir en la carpeta de descargas. Elige otra.' : x.message }; } }
  if (what === 'stop') return down.stop(v); if (what === 'drop') return down.drop(v);
  if (what === 'show') { const f = down.path(v); return f ? shell.showItemInFolder(f) : void shell.openPath(folder()); }
  if (what === 'pick') { const r = await dialog.showOpenDialog(win, { title: 'Carpeta para las descargas', defaultPath: folder(), properties: ['openDirectory', 'createDirectory'] }); if (!r.canceled && r.filePaths[0]) { prefs.dir = r.filePaths[0]; try { writeFileSync(PREFS, JSON.stringify(prefs)); } catch { /* sin permiso */ } } return folder(); }
});
// Bandeja, icono y OpenGL.
let win = null, tray = null, leaving = false; app.on('before-quit', () => { leaving = true; });
const picture = () => nativeImage.createFromPath(path.join(WEB, prefs.icon ? `icons/i-${prefs.icon}.png` : 'icons/512.png'));
function dress() {
  const i = picture(); if (i.isEmpty() || !win) return; if (process.platform === 'darwin') app.dock?.setIcon(i); else win.setIcon(i);
  if (!prefs.tray) { tray?.destroy(); tray = null; return; }
  const small = i.resize({ width: process.platform === 'darwin' ? 18 : 32 }), open = () => { win.show(); win.focus(); }; if (tray) return tray.setImage(small);
  tray = new Tray(small); tray.setToolTip('Nemo'); tray.on('click', open); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Abrir Nemo', click: open }, { label: 'Salir', click: () => app.quit() }]));
}
ipcMain.handle('desk', (e, k, v) => {
  mine(e); if (!({ tray: v => typeof v === 'boolean', gl: v => typeof v === 'boolean', icon: v => ['', 'azul', 'esmeralda', 'rosa', 'cobre', 'grafito'].includes(v) }[k]?.(v)) || (prefs[k] || (k === 'icon' ? '' : false)) === v) return;
  prefs[k] = v; try { writeFileSync(PREFS, JSON.stringify(prefs)); } catch { /* sin permiso */ } dress();
});
// Abre el vídeo en el programa que Windows tenga para listas .m3u (por ejemplo, VLC).
ipcMain.handle('open', async (e, { url, title }) => {
  mine(e); if (!isWeb(url)) return 'Enlace no válido';
  const f = path.join(app.getPath('temp'), 'nemo.m3u');
  await fs.writeFile(f, `#EXTM3U\n#EXTINF:-1,${String(title).replace(/[\r\n]/g, ' ')}\n${new URL(url).href}\n`);
  return shell.openPath(f);
});

// Actualización. Windows no deja tocar Nemo-PC.exe mientras está abierto, así que se descarga al lado, se comprueba su huella
// y se abre. La versión nueva espera a que se cierre la antigua y se copia encima: tus accesos directos siguen valiendo.
const REPO = 'dgoomeez002-afk/nemo', SELF = process.env.PORTABLE_EXECUTABLE_FILE, OLD = process.env.NEMO_SUSTITUIR;
// El archivo de siempre, sin «.v1.0.40» en el nombre: si se abre una copia con versión, los nombres no se van encadenando.
const plain = f => f && path.join(path.dirname(f), path.basename(f).replace(/(\.v\d+\.\d+\.\d+)+(?=\.exe$)/i, '')), EXE = plain(OLD || SELF);
// Instalada con Nemo-Instalar.exe: se actualiza pasando el instalador nuevo en silencio, que la cierra, la cambia y la vuelve a abrir.
const INSTALLED = !SELF && process.platform === 'win32' && app.isPackaged && existsSync(path.join(path.dirname(process.execPath), 'Uninstall Nemo.exe')), NAME = INSTALLED ? 'Nemo-Instalar.exe' : 'Nemo-PC.exe';
if (INSTALLED) app.setAppUserModelId('app.nemo.desktop');
const beside = tag => INSTALLED ? path.join(app.getPath('temp'), `Nemo-Instalar-${tag}.exe`) : EXE.replace(/\.exe$/i, '') + '.' + tag + '.exe';
async function takeOver() {
  if (INSTALLED) { const dir = app.getPath('temp'); for (const n of await fs.readdir(dir).catch(() => [])) if (/^Nemo-Instalar-v[\d.]+\.exe$/.test(n)) await fs.rm(path.join(dir, n), { force: true }).catch(() => {}); return; }
  if (!EXE) return;
  if (SELF !== EXE && !OLD && existsSync(EXE)) return; // una copia vieja abierta a mano no pisa la buena
  if (SELF !== EXE) for (let i = 0; i < 60; i++) {
    try { await fs.copyFile(SELF, EXE + '.tmp'); await fs.rename(EXE + '.tmp', EXE); break; } catch { await new Promise(r => setTimeout(r, 1000)); }
  }
  // Restos de otras actualizaciones. La que está abierta no se puede borrar: se irá la próxima vez.
  const base = path.basename(EXE).replace(/\.exe$/i, ''), dir = path.dirname(EXE);
  for (const n of await fs.readdir(dir).catch(() => [])) if (n.startsWith(base + '.') && /^((v\d+\.\d+\.\d+\.)+exe|exe\.(nueva|anterior|tmp))$/i.test(n.slice(base.length + 1)) && path.join(dir, n) !== SELF) await fs.rm(path.join(dir, n), { force: true }).catch(() => {});
}
let updating = false;
ipcMain.handle('update', async (e, tag) => {
  mine(e); if (updating) return;
  const say = (pct, error = null) => { if (!e.sender.isDestroyed()) e.sender.send('update', pct, error); };
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) return say(0, 'Versión no válida.');
  if (!EXE && !INSTALLED) { shell.openExternal(`https://github.com/${REPO}/releases/latest`); return say(0, 'Descárgala desde la página que se ha abierto y sustituye la que tienes.'); }
  updating = true; const next = beside(tag); let step = 'buscar la versión';
  try {
    const info = await (await net.fetch(`https://api.github.com/repos/${REPO}/releases/tags/${tag}`)).json(), asset = info.assets.find(a => a.name === NAME);
    if (!/^sha256:[0-9a-f]{64}$/.test(asset?.digest || '')) throw new Error('sin huella');
    step = 'descargarla'; const r = await net.fetch(`https://github.com/${REPO}/releases/download/${tag}/${NAME}`); if (!r.ok) throw new Error('descarga');
    const f = await fs.open(next, 'w'), sum = createHash('sha256'); let done = 0, last = -1;
    try { for await (const c of r.body) { await f.writeFile(c); sum.update(c); done += c.length; const p = Math.floor(done * 99 / asset.size); if (p !== last) say(last = p); } } finally { await f.close(); }
    step = 'comprobarla'; if ('sha256:' + sum.digest('hex') !== asset.digest) throw new Error('huella');
    step = 'abrirla'; app.releaseSingleInstanceLock();
    const env = { ...process.env, ...(INSTALLED ? {} : { NEMO_SUSTITUIR: EXE }) }; for (const k of Object.keys(env)) if (k.startsWith('PORTABLE_EXECUTABLE')) delete env[k];
    const child = spawn(next, INSTALLED ? ['--updated', '/S', '--force-run'] : [], { detached: true, stdio: 'ignore', env }); await new Promise((ok, ko) => { child.once('spawn', ok); child.once('error', ko); });
    child.unref(); app.quit();
  } catch (x) {
    app.requestSingleInstanceLock(); await fs.rm(next, { force: true }).catch(() => {}); updating = false;
    say(0, `No se ha podido actualizar: ha fallado al ${step}${x?.code ? ' (' + x.code + ')' : ''}. Puedes descargar la versión nueva desde GitHub.`);
  }
});

app.whenReady().then(async () => {
  if (!smoke) setTimeout(() => takeOver().catch(() => {}), 1500);
  protocol.handle('nemo', req => {
    const stream = /^\/__media\/([0-9a-f-]{36})$/.exec(new URL(req.url).pathname); if (stream) return media.response(stream[1]);
    const own = DOWN.exec(req.url); if (own) { const f = down.path(own[1]); return f ? serve(f, req.headers.get('range')) : new Response('', { status: 404 }); }
    const f = path.normalize(path.join(WEB, decodeURIComponent(new URL(req.url).pathname)));
    if (!f.startsWith(WEB + path.sep)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(f).href);
  });
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null); // en Mac, sin menú no van Cmd+C ni Cmd+Q
  const w = new BrowserWindow({ width: 1280, height: 800, minWidth: 420, minHeight: 500, backgroundColor: '#08191f', show: !smoke, autoHideMenuBar: true, icon: path.join(WEB, 'icons/512.png'),
    webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, additionalArguments: ['--nemo-version=' + app.getVersion(), '--nemo-desk=' + Buffer.from(JSON.stringify(prefs)).toString('base64')], sandbox: true, nodeIntegration: false } });
  w.webContents.setWindowOpenHandler(({ url }) => { if (isWeb(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('nemo://app/')) e.preventDefault(); });
  w.webContents.session.setPermissionRequestHandler((_, perm, ok) => ok(['fullscreen', 'clipboard-sanitized-write'].includes(perm)));
  // YouTube solo deja ver un tráiler a quien dice qué página lo enseña: se le da la de Nemo.
  w.webContents.session.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/embed/*'] }, (d, ok) => ok({ requestHeaders: { ...d.requestHeaders, Referer: 'https://dgoomeez002-afk.github.io/nemo/' } }));
  win = w; if (!smoke) dress(); w.on('close', e => { if (prefs.tray && tray && !leaving) { e.preventDefault(); w.webContents.executeJavaScript('globalThis.__media?.("pause")').catch(() => {}); w.hide(); } });
  app.on('second-instance', () => { if (w.isMinimized()) w.restore(); w.show(); w.focus(); }); app.on('activate', () => w.show());
  await w.loadURL('nemo://app/index.html');
  if (smoke) {
    await new Promise(r => setTimeout(r, 3000));
    const s = await w.webContents.executeJavaScript('({ready:!!window.__nemoReady, bridge:!!window.NemoNative, secure:isSecureContext, version:NemoNative.version(), text:document.body.innerText})');
    console.log(JSON.stringify(s)); app.exit(s.ready && s.bridge && s.secure ? 0 : 1);
  }
});
app.on('window-all-closed', () => app.quit());
