'use strict';
// The bridge between the viewer page and the desktop app (window.desktop).
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel, cb) => ipcRenderer.on(channel, (_e, data) => cb(data));

contextBridge.exposeInMainWorld('desktop', {
  info: () => ipcRenderer.invoke('info'),
  // files opened by double-click / "Open with" (paths come from the app, the page asks for their content)
  ready: () => ipcRenderer.invoke('ready'),
  readFile: (path) => ipcRenderer.invoke('read-file', path),
  onOpenFile: (cb) => on('open-file', cb),
  // file associations
  getAssoc: () => ipcRenderer.invoke('assoc-get'),
  setAssoc: (exts) => ipcRenderer.invoke('assoc-set', exts),
  // the earlier browser-installed version
  findBrowserApps: () => ipcRenderer.invoke('browser-apps'),
  removeBrowserApps: () => ipcRenderer.invoke('browser-remove'),
  // uninstall from inside the app
  uninstall: (alsoBrowser) => ipcRenderer.invoke('uninstall', alsoBrowser),
  // updates
  checkUpdate: () => ipcRenderer.invoke('update-check'),
  downloadUpdate: () => ipcRenderer.invoke('update-download'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  onUpdate: (cb) => on('update', cb),
});
