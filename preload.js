const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tocaDisco', {
  status: () => ipcRenderer.invoke('auth:status'),
  login: (clientId) => ipcRenderer.invoke('auth:login', clientId),
  logout: () => ipcRenderer.invoke('auth:logout'),
  api: (method, endpoint, body) => ipcRenderer.invoke('spotify:api', method, endpoint, body),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
});
