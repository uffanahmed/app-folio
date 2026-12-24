const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard } = require('electron');
const fileService = require('./file-service');
const { sampleFolderMedia } = require('./folder-mosaic');
const { runSearch } = require('./search-service');
const places = require('./places-service');
const { createPreviewCache } = require('./preview-cache');
const { buildContextMenu } = require('./menu');
const { buildTransferPrompt } = require('./transfer-prompt');
const pkg = require('../../package.json');

// Cut/copy state lives here because Electron's clipboard can't hold file references.
let fileClipboard = null; // { mode: 'copy' | 'cut', paths: string[] }
// The macOS Quick Look window process for the last Space press; replaced on each new preview.
let quickLookProcess = null;

// Running searches by "<webContentsId>:<searchId>", so a window can cancel its own search.
const activeSearches = new Map();

function registerSearchIpc() {
  ipcMain.handle('search:start', async (event, searchId, root, options) => {
    const key = `${event.sender.id}:${searchId}`;
    const signal = { cancelled: false };
    activeSearches.set(key, signal);
    try {
      return await runSearch(root, options, {
        signal,
        onBatch: (results, progress) => {
          if (!event.sender.isDestroyed()) event.sender.send('search:batch', { searchId, results, progress });
        },
      });
    } finally {
      activeSearches.delete(key);
    }
  });
  ipcMain.handle('search:cancel', (event, searchId) => {
    const signal = activeSearches.get(`${event.sender.id}:${searchId}`);
    if (signal) signal.cancelled = true;
  });
}

function registerFileIpc() {
  registerSearchIpc();
  ipcMain.handle('fs:home', () => app.getPath('home'));
  ipcMain.handle('fs:favorites', () => fileService.getFavorites());
  ipcMain.handle('fs:list', (_event, dirPath, options) => fileService.listDirectory(dirPath, options));
  ipcMain.handle('fs:folder-mosaic', (_event, dirPath, options) => sampleFolderMedia(dirPath, options).catch(() => null));
  ipcMain.handle('fs:stat', (_event, targetPath) => fileService.statEntry(targetPath));
  ipcMain.handle('fs:info', (_event, targetPath) => fileService.getInfo(targetPath));
  ipcMain.handle('fs:open', async (_event, targetPath) => {
    const error = await shell.openPath(targetPath);
    if (!error) void places.rememberOpened(targetPath);
    return error;
  });
  // Runs macOS Quick Look in its own process; a native preview call inside Electron is not safe on macOS 26.
  ipcMain.handle('fs:quick-look', (_event, paths) => {
    if (process.platform !== 'darwin') return 'Quick Look is only available on macOS';
    if (!Array.isArray(paths) || !paths.length || !paths.every((item) => typeof item === 'string')) {
      throw new TypeError('Quick Look paths must be a non-empty array of file paths');
    }
    quickLookProcess?.kill();
    const child = spawn('qlmanage', ['-p', ...paths], { stdio: 'ignore' });
    quickLookProcess = child;
    child.on('error', () => {});
    child.on('exit', () => {
      if (quickLookProcess === child) quickLookProcess = null;
    });
    return null;
  });
  ipcMain.handle('fs:reveal', (_event, targetPath) => shell.showItemInFolder(targetPath));
  ipcMain.handle('fs:trash', (_event, targetPath) => shell.trashItem(targetPath));
  ipcMain.handle('fs:mkdir', (_event, dirPath) => fileService.createFolder(dirPath));
  ipcMain.handle('fs:rename', (_event, targetPath, newName) => fileService.renameEntry(targetPath, newName));

  ipcMain.handle('fs:duplicate', async (_event, paths) => {
    const result = { count: 0, errors: [] };
    for (const p of paths) {
      const { count, errors } = await fileService.copyEntries([p], path.dirname(p));
      result.count += count;
      result.errors.push(...errors);
    }
    return result;
  });

  ipcMain.handle('fs:transfer', async (_event, paths, destDir, mode) => {
    if (!Array.isArray(paths) || !paths.every((item) => typeof item === 'string')) {
      throw new TypeError('Transfer paths must be an array of file paths');
    }
    if (!['copy', 'move'].includes(mode)) throw new TypeError('Transfer mode must be copy or move');
    const destination = await fileService.statEntry(destDir);
    if (!destination.isDirectory) throw new Error(`"${destDir}" is not a folder`);
    return mode === 'move'
      ? fileService.moveEntries(paths, destDir)
      : fileService.copyEntries(paths, destDir);
  });

  ipcMain.handle('clipboard:set', (_event, mode, paths) => {
    fileClipboard = { mode, paths };
    return paths.length;
  });

  ipcMain.handle('clipboard:paste', async (_event, destDir) => {
    if (!fileClipboard) return { count: 0, errors: [] };
    const destination = await fileService.statEntry(destDir);
    if (!destination.isDirectory) throw new Error(`"${destDir}" is not a folder`);

    const { mode, paths } = fileClipboard;
    const result =
      mode === 'cut'
        ? await fileService.moveEntries(paths, destDir)
        : await fileService.copyEntries(paths, destDir);

    // A cut is a one-time move, so the clipboard is cleared once it has been used.
    if (mode === 'cut') fileClipboard = null;
    return result;
  });

  ipcMain.handle('dialog:pickFolder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('dialog:confirm-transfer', async (event, paths, destDir, destinationLabel) => {
    if (!Array.isArray(paths) || paths.length === 0 || !paths.every((item) => typeof item === 'string')) {
      throw new TypeError('Transfer confirmation requires file paths');
    }
    const destination = await fileService.statEntry(destDir);
    if (!destination.isDirectory) throw new Error(`"${destDir}" is not a folder`);

    const win = BrowserWindow.fromWebContents(event.sender);
    const prompt = buildTransferPrompt(paths, destDir, destinationLabel);
    const options = {
      type: 'question',
      title: 'Copy or Move Items',
      ...prompt,
      buttons: ['Copy', 'Move', 'Cancel'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    };
    const { response } = win
      ? await dialog.showMessageBox(win, options)
      : await dialog.showMessageBox(options);
    return response === 0 ? 'copy' : response === 1 ? 'move' : null;
  });
}

function registerFavoriteIpc({ favoritesStore, windows }) {
  const notifyChanged = () => windows.broadcast('favorites:changed');

  ipcMain.handle('favorites:groups', () => favoritesStore.getGroups());
  ipcMain.handle('favorites:create-group', (_event, parentId, name) => {
    if (parentId !== null && typeof parentId !== 'string') throw new TypeError('Parent group id must be a string or null');
    if (typeof name !== 'string') throw new TypeError('Group name must be a string');
    const group = favoritesStore.createGroup(parentId, name);
    notifyChanged();
    return group;
  });
  ipcMain.handle('favorites:add-items', async (_event, groupId, paths) => {
    if (groupId !== null && typeof groupId !== 'string') throw new TypeError('Destination group id must be a string or null');
    if (!Array.isArray(paths) || !paths.every((item) => typeof item === 'string' && item)) {
      throw new TypeError('Favorite paths must be an array of file paths');
    }

    const items = await Promise.all(
      [...new Set(paths)].map(async (targetPath) => {
        const info = await fileService.getInfo(targetPath);
        return { path: targetPath, name: info.name, isDirectory: info.isDirectory };
      }),
    );
    const result = favoritesStore.addItems(groupId, items);
    if (result.added) notifyChanged();
    return result;
  });
  ipcMain.handle('favorites:rename-group', (_event, id, name) => {
    if (typeof id !== 'string' || typeof name !== 'string') throw new TypeError('Group id and name must be strings');
    const group = favoritesStore.renameGroup(id, name);
    notifyChanged();
    return group;
  });
  ipcMain.handle('favorites:move-node', (_event, id, parentId, beforeId) => {
    const validId = (value) => value === null || typeof value === 'string';
    if (typeof id !== 'string' || !validId(parentId) || !validId(beforeId)) {
      throw new TypeError('Move requires a favorite id, a parent id or null, and a position id or null');
    }
    favoritesStore.moveNode(id, parentId, beforeId);
    notifyChanged();
  });
  ipcMain.handle('favorites:delete-node', (_event, id) => {
    if (typeof id !== 'string') throw new TypeError('Favorite id must be a string');
    favoritesStore.deleteNode(id);
    notifyChanged();
  });
}

function registerAppIpc({ settingsStore, iconSets, windows }) {
  ipcMain.on('context:show', (event, payload) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const menu = buildContextMenu(event.sender, payload, {
      hasClipboard: Boolean(fileClipboard),
      tabsEnabled: settingsStore.get().tabs,
    });
    menu.popup({ window: win ?? undefined });
  });

  ipcMain.handle('settings:get', () => settingsStore.get());
  ipcMain.handle('settings:update', (_event, patch) => settingsStore.update(patch));

  ipcMain.handle('iconSets:list', () => iconSets.get());
  ipcMain.handle('iconSets:reload', () => iconSets.reload());
  ipcMain.handle('iconSets:openFolder', async () => shell.openPath(await iconSets.ensureUserDir()));

  ipcMain.handle('app:info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    description: pkg.description,
    homepage: pkg.homepage,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: `${os.type()} ${os.release()} (${process.arch})`,
  }));

  ipcMain.on('window:open-settings', () => windows.openSettingsWindow());
  ipcMain.on('window:open-remote', () => windows.openRemoteWindow());
}

function registerRemoteIpc({ remoteService }) {
  ipcMain.handle('remote:status', () => remoteService.status());
  ipcMain.handle('remote:set-credentials', (_event, password) => remoteService.setCredentials(password));
  ipcMain.handle('remote:unlock-credentials', () => remoteService.unlockCredentials());
  ipcMain.handle('remote:enable', () => remoteService.enable());
  ipcMain.handle('remote:disable', () => remoteService.disable());
  ipcMain.handle('remote:update-scope', (_event, scope) => remoteService.updateScope(scope));
  ipcMain.handle('remote:block-device', (_event, ip) => remoteService.blockDevice(ip));
  ipcMain.handle('remote:unblock-device', (_event, ip) => remoteService.unblockDevice(ip));
  ipcMain.handle('remote:copy-text', (_event, text) => {
    if (typeof text === 'string') clipboard.writeText(text);
  });
}

// Maps the range choices in Settings to an age window in milliseconds. "all" removes everything.
const CACHE_RANGES = {
  '1h': 60 * 60 * 1000,
  '5h': 5 * 60 * 60 * 1000,
  '1d': 24 * 60 * 60 * 1000,
  '1w': 7 * 24 * 60 * 60 * 1000,
  all: undefined,
};

// Generated thumbnails and video frames live under userData so the user can clear them from Settings.
function registerPreviewCacheIpc({ windows }) {
  const cacheDir = path.join(app.getPath('userData'), 'preview-cache');
  const cache = createPreviewCache(cacheDir);
  ipcMain.handle('preview-cache:status', (_event, paths) => cache.lookup(Array.isArray(paths) ? paths : []));
  ipcMain.handle('preview-cache:store', (_event, key, slot, data) => cache.store(key, slot, data));
  ipcMain.handle('preview-cache:size', () => cache.size());
  ipcMain.handle('preview-cache:clear', async (_event, range = 'all') => {
    if (!Object.hasOwn(CACHE_RANGES, range)) throw new TypeError('Unknown cache range');
    await cache.clear(CACHE_RANGES[range]);
    windows.broadcast('preview-cache:cleared');
  });
  // Creates the folder first, since the cache is created lazily and may not exist yet.
  ipcMain.handle('preview-cache:open-folder', async () => {
    await fs.mkdir(cacheDir, { recursive: true });
    return shell.openPath(cacheDir);
  });
}

function registerPlacesIpc({ windows }) {
  ipcMain.handle('places:locations', () => places.listLocations());
  ipcMain.handle('places:recents', () => places.listRecents());
  ipcMain.handle('places:tagged', (_event, tag) => places.listTagged(tag));
  ipcMain.handle('places:shared', () => places.sharedFolder());
  ipcMain.handle('places:eject', (_event, mountPath) => places.ejectVolume(mountPath));
  places.watchVolumes(() => windows.broadcast('places:changed'));
}

function registerIpc(services) {
  registerFileIpc();
  registerFavoriteIpc(services);
  registerAppIpc(services);
  registerPlacesIpc(services);
  registerPreviewCacheIpc(services);
  registerRemoteIpc(services);
}

module.exports = { registerIpc };
