const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, shell, Menu, ipcMain, dialog, clipboard, protocol, net } = require('electron');
const fileService = require('./file-service');
const { mediaPrivileges, registerMediaProtocol } = require('./media-protocol');

const isDev = process.argv.includes('--dev');
const RENDERER_DIR = path.join(__dirname, '..', 'renderer');

// The renderer uses ES modules, which browsers refuse to load over file://.
// A privileged app:// scheme serves them with a real origin.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  mediaPrivileges,
]);

// Cut/copy state lives here because Electron's clipboard can't hold file references.
let fileClipboard = null; // { mode: 'copy' | 'cut', paths: string[] }

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 640,
    minHeight: 400,
    title: 'AppFolio',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    backgroundColor: '#1e1e1e',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      plugins: true,
      sandbox: true,
    },
  });

  win.loadURL('app://renderer/index.html');

  if (isDev) {
    win.webContents.openDevTools({ mode: 'detach' });
  }

  // Open external links in the default browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  return win;
}

function buildMenu(getFocusedWindow) {
  const send = (channel, payload) => () => getFocusedWindow()?.webContents.send(channel, payload);

  // Text fields need native clipboard behavior; the file list needs app-level file actions.
  const textAware = (role, channel) => ({
    click: async (_item, win) => {
      const target = win ?? getFocusedWindow();
      if (!target) return;
      const isTyping = await target.webContents.executeJavaScript(
        "['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)",
      );
      if (isTyping) target.webContents[role]();
      else target.webContents.send(channel);
    },
  });

  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => createWindow() },
        { label: 'New Folder', accelerator: 'Shift+CmdOrCtrl+N', click: send('menu:new-folder') },
        { type: 'separator' },
        { label: 'Refresh', accelerator: 'CmdOrCtrl+R', click: send('menu:refresh') },
        { type: 'separator' },
        process.platform === 'darwin' ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { label: 'Cut', accelerator: 'CmdOrCtrl+X', ...textAware('cut', 'menu:cut') },
        { label: 'Copy', accelerator: 'CmdOrCtrl+C', ...textAware('copy', 'menu:copy') },
        { label: 'Paste', accelerator: 'CmdOrCtrl+V', ...textAware('paste', 'menu:paste') },
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', ...textAware('selectAll', 'menu:select-all') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'List', accelerator: 'CmdOrCtrl+1', click: send('menu:view', 'list') },
        { label: 'Icons', accelerator: 'CmdOrCtrl+2', click: send('menu:view', 'icons') },
        { label: 'Thumbnails', accelerator: 'CmdOrCtrl+3', click: send('menu:view', 'thumbnails') },
        { type: 'separator' },
        { label: 'Toggle Hidden Files', accelerator: 'CmdOrCtrl+Shift+.', click: send('menu:toggle-hidden') },
        { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+Alt+S', click: send('menu:toggle-sidebar') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Go',
      submenu: [
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: send('menu:back') },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: send('menu:forward') },
        { label: 'Go to Folder…', accelerator: 'CmdOrCtrl+L', click: send('menu:focus-address') },
        { label: 'Enclosing Folder', accelerator: 'CmdOrCtrl+Up', click: send('menu:up') },
        { label: 'Home', accelerator: 'Shift+CmdOrCtrl+H', click: send('menu:home') },
      ],
    },
    { role: 'windowMenu' },
  ];

  return Menu.buildFromTemplate(template);
}

function openInTerminal(dirPath) {
  spawn('open', ['-a', 'Terminal', dirPath], { detached: true, stdio: 'ignore' }).unref();
}

// Items are built from the renderer's payload; every file action is sent back so the UI can refresh.
function buildContextMenu(sender, payload) {
  const paths = payload.paths ?? [];
  const hasSelection = paths.length > 0;
  const single = paths.length === 1;
  const isMac = process.platform === 'darwin';
  const send = (action) => () => sender.send('context:action', { ...payload, action });

  const items = [];

  if (hasSelection) {
    items.push(
      { label: 'Open', click: send('open') },
      {
        label: isMac ? 'Reveal in Finder' : 'Show in Folder',
        click: () => paths.forEach((p) => shell.showItemInFolder(p)),
      },
      { type: 'separator' },
      { label: 'Cut', click: send('cut') },
      { label: 'Copy', click: send('copy') },
    );
  }

  items.push({
    label: 'Paste',
    enabled: Boolean(fileClipboard),
    click: send('paste'),
  });

  if (hasSelection) {
    items.push(
      { type: 'separator' },
      { label: 'Duplicate', click: send('duplicate') },
      { label: 'Rename…', enabled: single, click: send('rename') },
      { label: 'Move to Trash', click: send('trash') },
      { type: 'separator' },
      { label: single ? 'Copy Path' : 'Copy Paths', click: () => clipboard.writeText(paths.join('\n')) },
    );
  } else {
    items.push(
      { type: 'separator' },
      { label: 'New Folder', click: send('newFolder') },
      { label: 'Select All', click: send('selectAll') },
      { label: 'Refresh', click: send('refresh') },
      { type: 'separator' },
      { label: 'Copy Folder Path', click: () => clipboard.writeText(payload.currentDir) },
    );
  }

  if (isMac) {
    items.push({ label: 'Open in Terminal', click: () => openInTerminal(payload.pasteTarget) });
  }

  return Menu.buildFromTemplate(items);
}

function registerIpc() {
  ipcMain.handle('fs:home', () => app.getPath('home'));
  ipcMain.handle('fs:favorites', () => fileService.getFavorites());
  ipcMain.handle('fs:list', (_event, dirPath, options) => fileService.listDirectory(dirPath, options));
  ipcMain.handle('fs:stat', (_event, targetPath) => fileService.statEntry(targetPath));
  ipcMain.handle('fs:open', (_event, targetPath) => shell.openPath(targetPath));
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

  ipcMain.on('context:show', (event, payload) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    buildContextMenu(event.sender, payload).popup({ window: win ?? undefined });
  });

  ipcMain.handle('dialog:pickFolder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  });
}

app.whenReady().then(() => {
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
    const file = path.resolve(RENDERER_DIR, `.${relative}`);
    if (!file.startsWith(RENDERER_DIR + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(file).toString());
  });

  registerMediaProtocol(protocol);
  registerIpc();

  let lastFocused = null;
  const getFocusedWindow = () => BrowserWindow.getFocusedWindow() ?? lastFocused;

  Menu.setApplicationMenu(buildMenu(getFocusedWindow));
  createWindow();

  app.on('browser-window-focus', (_event, win) => {
    lastFocused = win;
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
