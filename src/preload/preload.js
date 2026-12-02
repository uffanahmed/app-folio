const { contextBridge, ipcRenderer } = require('electron');

// Narrow, explicit API surface. The renderer never gets raw Node or ipcRenderer access.
contextBridge.exposeInMainWorld('folio', {
  home: () => ipcRenderer.invoke('fs:home'),
  favorites: () => ipcRenderer.invoke('fs:favorites'),
  list: (dirPath, options) => ipcRenderer.invoke('fs:list', dirPath, options),
  stat: (targetPath) => ipcRenderer.invoke('fs:stat', targetPath),
  open: (targetPath) => ipcRenderer.invoke('fs:open', targetPath),
  reveal: (targetPath) => ipcRenderer.invoke('fs:reveal', targetPath),
  trash: (targetPath) => ipcRenderer.invoke('fs:trash', targetPath),
  mkdir: (dirPath) => ipcRenderer.invoke('fs:mkdir', dirPath),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  rename: (targetPath, newName) => ipcRenderer.invoke('fs:rename', targetPath, newName),
  duplicate: (paths) => ipcRenderer.invoke('fs:duplicate', paths),
  thumbnail: (targetPath, size) => ipcRenderer.invoke('fs:thumbnail', targetPath, size),
  icon: (targetPath) => ipcRenderer.invoke('fs:icon', targetPath),
  setClipboard: (mode, paths) => ipcRenderer.invoke('clipboard:set', mode, paths),
  paste: (destDir) => ipcRenderer.invoke('clipboard:paste', destDir),
  showContextMenu: (payload) => ipcRenderer.send('context:show', payload),
  onContextAction: (callback) => {
    ipcRenderer.on('context:action', (_event, payload) => callback(payload));
  },
  onMenu: (channel, callback) => {
    const allowed = [
      'menu:new-folder',
      'menu:refresh',
      'menu:toggle-hidden',
      'menu:toggle-sidebar',
      'menu:back',
      'menu:forward',
      'menu:up',
      'menu:home',
      'menu:view',
      'menu:cut',
      'menu:copy',
      'menu:paste',
      'menu:select-all',
      'menu:focus-address',
    ];
    if (!allowed.includes(channel)) return;
    ipcRenderer.on(channel, (_event, payload) => callback(payload));
  },
});
