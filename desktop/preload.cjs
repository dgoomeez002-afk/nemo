const { contextBridge, ipcRenderer } = require('electron');
const version = (process.argv.find(a => a.startsWith('--nemo-version=')) || '').split('=')[1] || '0.0.0';
ipcRenderer.on('update', (_, pct, error) => window.postMessage({ nemoUpdate: [pct, error] }, location.origin));
contextBridge.exposeInMainWorld('NemoNative', {
  http: (id, method, url, headers, body) => ipcRenderer.invoke('http', { method, url, headers, body }),
  bytes: (id, url, start, length, headers) => ipcRenderer.invoke('bytes', { url, start, length, headers }),
  version: () => version,
  update: tag => { ipcRenderer.invoke('update', tag); },
  open: (url, title) => ipcRenderer.invoke('open', { url, title }),
});
