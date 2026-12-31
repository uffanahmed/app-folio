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
const { createOperationQueue } = require('./operation-queue');
const { compareFolders } = require('./folder-comparison');
const bulkRename = require('./bulk-rename');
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

function registerFileIpc({ windows }) {
  const renameSessions = new Map();
  ipcMain.handle('bulk-rename:open', async (_event, paths, currentDir, showHidden) => {
    let targets = paths;
    if (!Array.isArray(targets)) throw new TypeError('Expected selected paths.');
    if (!targets.length) {
      const listing = await fileService.listDirectory(currentDir, { showHidden: showHidden === true });
      targets = listing.entries.map((entry) => entry.path);
    }
    if (!targets.length) throw new Error('There are no items to rename.');
    const entries = await bulkRename.loadEntries(targets);
    const win = windows.openBulkRenameWindow();
    renameSessions.set(win.webContents.id, { entries, running: false, previewSequence: 0, preview: null });
    win.on('closed', () => renameSessions.delete(win.webContents.id));
  });
  const getSession = (event) => {
    const session = renameSessions.get(event.sender.id);
    if (!session) throw new Error('Bulk rename session is unavailable.');
    return session;
  };
  ipcMain.handle('bulk-rename:entries', (event) => getSession(event).entries);
  ipcMain.handle('bulk-rename:preview', async (event, rules) => {
    const session = getSession(event);
    const sequence = ++session.previewSequence;
    const entries = await bulkRename.expandEntries(session.entries, rules);
    const rows = await bulkRename.preview(entries, rules);
    if (sequence === session.previewSequence) session.preview = { rules: JSON.stringify(rules), entries, rows };
    return rows;
  });
  ipcMain.handle('bulk-rename:run', async (event, rules) => {
    const session = getSession(event);
    if (session.running) throw new Error('A rename is already in progress.');
    if (!session.preview || session.preview.rules !== JSON.stringify(rules)) throw new Error('The rules changed. Review the latest preview before renaming.');
    session.running = true;
    try {
      const result = await bulkRename.run(session.preview.entries, rules, (progress) => {
        if (!event.sender.isDestroyed()) event.sender.send('bulk-rename:progress', progress);
      }, session.preview.rows);
      windows.broadcast('bulk-rename:changed');
      return result;
    } finally {
      session.running = false;
    }
  });
  const queue = createOperationQueue({
    notify: (jobs) => windows.broadcast('operations:changed', jobs),
    trash: (target) => shell.trashItem(target),
  });
  const enqueueTransfer = (paths, destination, mode) => {
    if (!Array.isArray(paths)) throw new TypeError('Transfer paths must be an array.');
    if (!paths.length) return { count: 0, errors: [] };
    return queue.enqueue(mode, paths.map((source) => ({ source, destination })), `${mode === 'move' ? 'Move' : 'Copy'} to ${destination}`);
  };
  ipcMain.handle('operations:list', () => queue.snapshot());
  ipcMain.handle('operations:cancel', (_event, id) => queue.cancel(id));
  ipcMain.handle('operations:undo', (_event, id) => queue.undo(id));
  ipcMain.handle('folders:compare', (_event, left, right, options) => compareFolders(left, right, options));
  ipcMain.handle('folders:copy-missing', async (_event, left, right, direction, selected, options) => {
    if (!['left', 'right'].includes(direction) || !Array.isArray(selected) || !selected.length) {
      throw new TypeError('Select files and a copy direction.');
    }
    const comparison = await compareFolders(left, right, options);
    const available = new Set(comparison.rows.filter((row) => row.status === direction && row.copyable).map((row) => row.relative));
    const sources = [...new Set(selected)];
    if (!sources.every((relative) => available.has(relative))) throw new Error('The comparison has changed. Compare the folders again.');
    const from = comparison[direction];
    const to = comparison[direction === 'left' ? 'right' : 'left'];
    return queue.enqueue('copy', sources.map((relative) => ({
      source: path.join(from, relative),
      destination: path.dirname(path.join(to, relative)),
      expectedTarget: path.join(to, relative),
    })), `Copy missing files to ${to}`);
  });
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

  ipcMain.handle('fs:duplicate', (_event, paths) => {
    if (!Array.isArray(paths) || !paths.every((item) => typeof item === 'string')) throw new TypeError('Duplicate paths must be an array of file paths.');
    if (!paths.length) return { count: 0, errors: [] };
    return queue.enqueue('copy', paths.map((source) => ({ source, destination: path.dirname(source) })), 'Duplicate items');
  });

  ipcMain.handle('fs:transfer', (_event, paths, destDir, mode) => enqueueTransfer(paths, destDir, mode));

  ipcMain.handle('clipboard:set', (_event, mode, paths) => {
    fileClipboard = { mode, paths };
    return paths.length;
  });

  ipcMain.handle('clipboard:paste', async (_event, destDir) => {
    if (!fileClipboard) return { count: 0, errors: [] };
    const destination = await fileService.statEntry(destDir);
    if (!destination.isDirectory) throw new Error(`"${destDir}" is not a folder`);

    const clipboard = fileClipboard;
    if (!clipboard) return { count: 0, errors: [] };
    const { mode, paths } = clipboard;
    if (mode === 'cut') fileClipboard = null;
    const result = await enqueueTransfer(paths, destDir, mode === 'cut' ? 'move' : 'copy');
    if (mode === 'cut' && result.cancelled && !result.count && !fileClipboard) fileClipboard = clipboard;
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
  ipcMain.handle('remote:block-device', (_event, id) => remoteService.blockDevice(id));
  ipcMain.handle('remote:unblock-device', (_event, id) => remoteService.unblockDevice(id));
  ipcMain.handle('remote:history', () => remoteService.history());
  ipcMain.handle('remote:clear-history', () => remoteService.clearHistory());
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
  registerFileIpc(services);
  registerFavoriteIpc(services);
  registerAppIpc(services);
  registerPlacesIpc(services);
  registerPreviewCacheIpc(services);
  registerRemoteIpc(services);
}

module.exports = { registerIpc };
