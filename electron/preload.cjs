// electron/preload.cjs
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  articles: { openPortal: () => ipcRenderer.invoke('articles:openPortal') },
  catalog: { openPublication: json => ipcRenderer.invoke('catalog:openPublication', json), copyAndOpenPublication: json => ipcRenderer.invoke('catalog:copyAndOpenPublication', json) },
  updates: { openRelease: tag => ipcRenderer.invoke('updates:openRelease', tag) },
  macroLibrary: {
    getFolder: () => ipcRenderer.invoke('macroLibrary:getFolder'),
    setFolder: path => ipcRenderer.invoke('macroLibrary:setFolder', path),
    chooseFolder: () => ipcRenderer.invoke('macroLibrary:chooseFolder'),
    list: () => ipcRenderer.invoke('macroLibrary:list'),
    read: relativePath => ipcRenderer.invoke('macroLibrary:read', relativePath)
  },
  recentFiles: {
    list:()=>ipcRenderer.invoke('recentFiles:list'),
    remember:paths=>ipcRenderer.invoke('recentFiles:remember',paths),
    read:id=>ipcRenderer.invoke('recentFiles:read',id),
    remove:id=>ipcRenderer.invoke('recentFiles:remove',id),
    clear:()=>ipcRenderer.invoke('recentFiles:clear')
  },
  cadExport: {
    getStatus: () => ipcRenderer.invoke('cadExport:getStatus'),
    chooseConverter: () => ipcRenderer.invoke('cadExport:chooseConverter'),
    setConverterPath: converterPath => ipcRenderer.invoke('cadExport:setConverterPath', converterPath),
    convertDxfToDwg: payload => ipcRenderer.invoke('cadExport:convertDxfToDwg', payload)
  },
  openFile: () => ipcRenderer.invoke('dialog:openFile'),
  saveFile: (options) => ipcRenderer.invoke('dialog:saveFile', options),
  onMenuAction: (channel, callback) => {
    ipcRenderer.on(channel, (_event, ...args) => callback(...args));
  }
});
