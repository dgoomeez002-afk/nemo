const { contextBridge, ipcRenderer, webFrame } = require('electron');
const version = (process.argv.find(a => a.startsWith('--nemo-version=')) || '').split('=')[1] || '0.0.0';
let desk = {}; try { desk = JSON.parse(atob((process.argv.find(a => a.startsWith('--nemo-desk=')) || '').slice(12))) || {}; } catch { /* sin ajustes */ }
ipcRenderer.on('update', (_, pct, error) => window.postMessage({ nemoUpdate: [pct, error] }, location.origin));
ipcRenderer.on('cues', (_, id, cues) => window.postMessage({ nemoCues: [id, cues] }, location.origin));
ipcRenderer.on('down', (_, l) => window.postMessage({ nemoDown: l }, location.origin));
contextBridge.exposeInMainWorld('NemoNative', {
  down: (what, v) => ipcRenderer.invoke('down', what, v),
  media: { probe: (url, headers) => ipcRenderer.invoke('media-probe', url, headers), open: o => ipcRenderer.invoke('media-open', o), close: id => { ipcRenderer.invoke('media-close', id); } },
  frame: (id, url, second, headers) => ipcRenderer.invoke('media-frame', { url, second, headers }),
  http: (id, method, url, headers, body) => ipcRenderer.invoke('http', { method, url, headers, body }),
  bytes: (id, url, start, length, headers) => ipcRenderer.invoke('bytes', { url, start, length, headers }),
  version: () => version,
  desk: { get: k => desk[k], set: (k, v) => { desk[k] = v; ipcRenderer.invoke('desk', k, v); } },
  zoom: z => webFrame.setZoomFactor(Math.min(2, Math.max(.5, Number(z) || 1))),
  update: tag => { ipcRenderer.invoke('update', tag); },
  open: (url, title) => ipcRenderer.invoke('open', { url, title }),
});
