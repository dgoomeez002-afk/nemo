import { app, BrowserWindow, Menu, ipcMain, net, protocol, shell } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(HERE, 'web'), smoke = process.argv.includes('--smoke');
const isWeb = u => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };
protocol.registerSchemesAsPrivileged([{ scheme: 'nemo', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.commandLine.appendSwitch('disable-features', 'AutoupgradeMixedContent'); // vídeos http de tu red local
if (!app.requestSingleInstanceLock()) app.quit();

const mine = e => { if (!e.senderFrame?.url.startsWith('nemo://app/')) throw new Error('Origen no permitido'); };
ipcMain.handle('http', async (e, { method, url, headers, body }) => {
  mine(e);
  if (!isWeb(url) || !['GET', 'POST'].includes(method)) return { status: 0, text: '' };
  try {
    const r = await net.fetch(url, { method, headers: JSON.parse(headers), body: method === 'POST' ? body : undefined, credentials: 'omit', signal: AbortSignal.timeout(20000) });
    return { status: r.status, text: await r.text() };
  } catch { return { status: 0, text: '' }; }
});
// Abre el vídeo en el programa que Windows tenga para listas .m3u (por ejemplo, VLC).
ipcMain.handle('open', async (e, { url, title }) => {
  mine(e); if (!isWeb(url)) return 'Enlace no válido';
  const f = path.join(app.getPath('temp'), 'nemo.m3u');
  await fs.writeFile(f, `#EXTM3U\n#EXTINF:-1,${String(title).replace(/[\r\n]/g, ' ')}\n${new URL(url).href}\n`);
  return shell.openPath(f);
});

app.whenReady().then(async () => {
  protocol.handle('nemo', req => {
    const f = path.normalize(path.join(WEB, decodeURIComponent(new URL(req.url).pathname)));
    if (!f.startsWith(WEB + path.sep)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(f).href);
  });
  Menu.setApplicationMenu(null);
  const w = new BrowserWindow({ width: 1280, height: 800, minWidth: 420, minHeight: 500, backgroundColor: '#08191f', show: !smoke, autoHideMenuBar: true, icon: path.join(WEB, 'icons/512.png'),
    webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  w.webContents.setWindowOpenHandler(({ url }) => { if (isWeb(url)) shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('nemo://app/')) e.preventDefault(); });
  w.webContents.session.setPermissionRequestHandler((_, perm, ok) => ok(['fullscreen', 'clipboard-sanitized-write'].includes(perm)));
  app.on('second-instance', () => { if (w.isMinimized()) w.restore(); w.focus(); });
  await w.loadURL('nemo://app/index.html');
  if (smoke) {
    await new Promise(r => setTimeout(r, 3000));
    const s = await w.webContents.executeJavaScript('({ready:!!window.__nemoReady, bridge:!!window.NemoNative, secure:isSecureContext, text:document.body.innerText})');
    console.log(JSON.stringify(s)); app.exit(s.ready && s.bridge && s.secure ? 0 : 1);
  }
});
app.on('window-all-closed', () => app.quit());
