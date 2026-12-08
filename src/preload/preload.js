const { contextBridge, ipcRenderer } = require('electron');

const MENU_CHANNELS = [
  'menu:new-folder',
  'menu:refresh',
  'menu:toggle-hidden',
  'menu:toggle-sidebar',
  'menu:toggle-info',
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
  'menu:search',
  'menu:new-tab',
  'menu:close-tab',
  'menu:next-tab',
  'menu:prev-tab',
];

const subscribe = (channel, callback) => {
  ipcRenderer.on(channel, (_event, payload) => callback(payload));
};

// Narrow, explicit API surface. The renderer never gets raw Node or ipcRenderer access.
contextBridge.exposeInMainWorld('folio', {
  home: () => ipcRenderer.invoke('fs:home'),
  favorites: () => ipcRenderer.invoke('fs:favorites'),
  favoriteGroups: () => ipcRenderer.invoke('favorites:groups'),
  createFavoriteGroup: (parentId, name) => ipcRenderer.invoke('favorites:create-group', parentId, name),
  addFavoriteItems: (groupId, paths) => ipcRenderer.invoke('favorites:add-items', groupId, paths),
  renameFavoriteGroup: (id, name) => ipcRenderer.invoke('favorites:rename-group', id, name),
  moveFavoriteNode: (id, parentId, beforeId) => ipcRenderer.invoke('favorites:move-node', id, parentId, beforeId),
  deleteFavoriteNode: (id) => ipcRenderer.invoke('favorites:delete-node', id),
  onFavoritesChanged: (callback) => subscribe('favorites:changed', callback),
  startSearch: (searchId, root, options) => ipcRenderer.invoke('search:start', searchId, root, options),
  cancelSearch: (searchId) => ipcRenderer.invoke('search:cancel', searchId),
  onSearchBatch: (callback) => subscribe('search:batch', callback),
  locations: () => ipcRenderer.invoke('places:locations'),
  recents: () => ipcRenderer.invoke('places:recents'),
  sharedFolder: () => ipcRenderer.invoke('places:shared'),
  ejectVolume: (mountPath) => ipcRenderer.invoke('places:eject', mountPath),
  onPlacesChanged: (callback) => subscribe('places:changed', callback),
  list: (dirPath, options) => ipcRenderer.invoke('fs:list', dirPath, options),
  folderMosaic: (dirPath, options) => ipcRenderer.invoke('fs:folder-mosaic', dirPath, options),
  stat: (targetPath) => ipcRenderer.invoke('fs:stat', targetPath),
  info: (targetPath) => ipcRenderer.invoke('fs:info', targetPath),
  open: (targetPath) => ipcRenderer.invoke('fs:open', targetPath),
  quickLook: (paths) => ipcRenderer.invoke('fs:quick-look', paths),
  reveal: (targetPath) => ipcRenderer.invoke('fs:reveal', targetPath),
  trash: (targetPath) => ipcRenderer.invoke('fs:trash', targetPath),
  mkdir: (dirPath) => ipcRenderer.invoke('fs:mkdir', dirPath),
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  rename: (targetPath, newName) => ipcRenderer.invoke('fs:rename', targetPath, newName),
  duplicate: (paths) => ipcRenderer.invoke('fs:duplicate', paths),
  transfer: (paths, destDir, mode) => ipcRenderer.invoke('fs:transfer', paths, destDir, mode),
  confirmTransfer: (paths, destDir, destinationLabel) =>
    ipcRenderer.invoke('dialog:confirm-transfer', paths, destDir, destinationLabel),
  setClipboard: (mode, paths) => ipcRenderer.invoke('clipboard:set', mode, paths),
  paste: (destDir) => ipcRenderer.invoke('clipboard:paste', destDir),
  showContextMenu: (payload) => ipcRenderer.send('context:show', payload),
  onContextAction: (callback) => subscribe('context:action', callback),
  onMenu: (channel, callback) => {
    if (MENU_CHANNELS.includes(channel)) subscribe(channel, callback);
  },

  appInfo: () => ipcRenderer.invoke('app:info'),
  openSettings: () => ipcRenderer.send('window:open-settings'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  onSettingsChanged: (callback) => subscribe('settings:changed', callback),
  listIconSets: () => ipcRenderer.invoke('iconSets:list'),
  reloadIconSets: () => ipcRenderer.invoke('iconSets:reload'),
  openIconSetsFolder: () => ipcRenderer.invoke('iconSets:openFolder'),
  onIconSetsChanged: (callback) => subscribe('iconSets:changed', callback),
});
