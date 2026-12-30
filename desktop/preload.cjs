const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('NemoNative', {
  http: (id, method, url, headers, body) => ipcRenderer.invoke('http', { method, url, headers, body }),
  open: (url, title) => ipcRenderer.invoke('open', { url, title }),
});
