const path = require('node:path');
const { BrowserWindow, shell, nativeTheme } = require('electron');

const PRELOAD = path.join(__dirname, '..', 'preload', 'preload.js');
const isDev = process.argv.includes('--dev');

const mainWindows = new Set();
let lastMainWindow = null;
let settingsWindow = null;
let aboutWindow = null;
let remoteWindow = null;

const backgroundColor = () => (nativeTheme.shouldUseDarkColors ? '#1e1e1e' : '#f5f5f7');

const webPreferences = (extra = {}) => ({
  preload: PRELOAD,
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  ...extra,
});

// Open external links in the default browser, never inside the app.
const openLinksExternally = (win) => {
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
};

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 720,
    minHeight: 420,
    title: 'Folio',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 25 },
    backgroundColor: backgroundColor(),
    webPreferences: webPreferences({ plugins: true }),
  });

  win.loadURL('app://renderer/index.html');
  if (isDev) win.webContents.openDevTools({ mode: 'detach' });
  openLinksExternally(win);

  mainWindows.add(win);
  lastMainWindow = win;
  win.on('focus', () => {
    lastMainWindow = win;
  });
  win.on('closed', () => {
    mainWindows.delete(win);
    if (lastMainWindow === win) lastMainWindow = [...mainWindows].pop() ?? null;
  });
  return win;
}

const isMainWindow = (win) => mainWindows.has(win);

// Menu commands target the focused explorer window, or the last one used when Settings has focus.
const getActiveMainWindow = () => {
  const focused = BrowserWindow.getFocusedWindow();
  return focused && isMainWindow(focused) ? focused : lastMainWindow;
};

const showWhenReady = (win) => win.once('ready-to-show', () => win.show());

// Settings and Remote Access stay above the explorer windows until they are closed.
const keepFloating = (win) => win.setAlwaysOnTop(true, 'floating');

function openSettingsWindow() {
  if (settingsWindow) {
    settingsWindow.show();
    settingsWindow.focus();
    return settingsWindow;
  }
  const win = new BrowserWindow({
    width: 780,
    height: 580,
    minWidth: 680,
    minHeight: 460,
    title: 'Settings',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 18 },
    minimizable: false,
    fullscreenable: false,
    show: false,
    backgroundColor: backgroundColor(),
    webPreferences: webPreferences(),
  });
  win.loadURL('app://renderer/settings.html');
  openLinksExternally(win);
  keepFloating(win);
  showWhenReady(win);
  win.on('closed', () => {
    settingsWindow = null;
  });
  settingsWindow = win;
  return win;
}

function openRemoteWindow() {
  if (remoteWindow) {
    remoteWindow.show();
    remoteWindow.focus();
    return remoteWindow;
  }
  const win = new BrowserWindow({
    width: 620,
    height: 640,
    minWidth: 560,
    minHeight: 520,
    title: 'Remote Access',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 18 },
    minimizable: false,
    fullscreenable: false,
    show: false,
    backgroundColor: backgroundColor(),
    webPreferences: webPreferences(),
  });
  win.loadURL('app://renderer/remote.html');
  openLinksExternally(win);
  keepFloating(win);
  showWhenReady(win);
  win.on('closed', () => {
    remoteWindow = null;
  });
  remoteWindow = win;
  return win;
}

function openAboutWindow() {
  if (aboutWindow) {
    aboutWindow.show();
    aboutWindow.focus();
    return aboutWindow;
  }
  const win = new BrowserWindow({
    width: 360,
    height: 440,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: 'About Folio',
    titleBarStyle: 'hiddenInset',
    show: false,
    backgroundColor: backgroundColor(),
    webPreferences: webPreferences(),
  });
  win.loadURL('app://renderer/about.html');
  openLinksExternally(win);
  showWhenReady(win);
  win.on('closed', () => {
    aboutWindow = null;
  });
  aboutWindow = win;
  return win;
}

function openBulkRenameWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 760,
    minHeight: 560,
    title: 'Bulk Rename',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 22 },
    show: false,
    backgroundColor: backgroundColor(),
    webPreferences: webPreferences(),
  });
  win.loadURL('app://renderer/bulk-rename.html');
  openLinksExternally(win);
  showWhenReady(win);
  return win;
}

const broadcast = (channel, payload) => {
  BrowserWindow.getAllWindows().forEach((win) => win.webContents.send(channel, payload));
};

// Keeps the area behind the page in sync when the theme changes, so resizing never flashes the wrong color.
nativeTheme.on('updated', () => {
  BrowserWindow.getAllWindows().forEach((win) => win.setBackgroundColor(backgroundColor()));
});

module.exports = {
  createMainWindow,
  openSettingsWindow,
  openAboutWindow,
  openRemoteWindow,
  openBulkRenameWindow,
  getActiveMainWindow,
  isMainWindow,
  broadcast,
};
