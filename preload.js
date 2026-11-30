const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  minimize: () => ipcRenderer.invoke('window:minimize'),
  close: () => ipcRenderer.invoke('window:close'),
  togglePin: () => ipcRenderer.invoke('window:togglePin'),
  getPinState: () => ipcRenderer.invoke('window:getPinState'),
  setOpacity: (val) => ipcRenderer.invoke('window:setOpacity', val),
  getOpacity: () => ipcRenderer.invoke('window:getOpacity'),
});
