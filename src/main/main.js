const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { app, BrowserWindow, Menu, protocol, net, nativeTheme } = require('electron');
const { mediaPrivileges, registerMediaProtocol } = require('./media-protocol');
const { createSettingsStore } = require('./settings-store');
const { createFavoritesStore } = require('./favorites-store');
const { getFavorites } = require('./file-service');
const { loadIconSets, ensureUserIconDir } = require('./icon-sets');
const { buildAppMenu } = require('./menu');
const { registerIpc } = require('./ipc');
const windows = require('./windows');
const { createRemoteService } = require('./remote-service');

// Set before anything reads userData, so settings live in ~/Library/Application Support/Folio.
app.setName('Folio');
app.setPath('userData', path.join(app.getPath('appData'), 'Folio'));

const RENDERER_DIR = path.join(__dirname, '..', 'renderer');
const BUNDLED_ICON_SETS = path.join(__dirname, '..', '..', 'resources', 'icon-sets');
const APP_ICON = path.join(__dirname, '..', '..', 'resources', 'icon.png');

// The renderer uses ES modules, which browsers refuse to load over file://.
// A privileged app:// scheme serves them with a real origin.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  mediaPrivileges,
]);

function serveRenderer(request) {
  const { pathname } = new URL(request.url);
  const relative = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const file = path.resolve(RENDERER_DIR, `.${relative}`);
  if (!file.startsWith(RENDERER_DIR + path.sep)) {
    return new Response('Forbidden', { status: 403 });
  }
  return net.fetch(pathToFileURL(file).toString());
}

// Icon sets are cached; reloading re-reads both manifests and tells every window.
function createIconSetsService() {
  const dirs = { bundledDir: BUNDLED_ICON_SETS, userDir: path.join(app.getPath('userData'), 'icon-sets') };
  let cache = null;
  return {
    get: () => (cache ??= loadIconSets(dirs)),
    reload: async () => {
      cache = loadIconSets(dirs);
      const result = await cache;
      windows.broadcast('iconSets:changed', result);
      return result;
    },
    ensureUserDir: () => ensureUserIconDir(dirs.userDir),
  };
}

app.whenReady().then(() => {
  if (app.dock) app.dock.setIcon(APP_ICON);
  protocol.handle('app', serveRenderer);
  registerMediaProtocol(protocol);

  const settingsStore = createSettingsStore(path.join(app.getPath('userData'), 'settings.json'));
  nativeTheme.themeSource = settingsStore.load().theme;
  const favoritesStore = createFavoritesStore(path.join(app.getPath('userData'), 'favorites.json'));
  favoritesStore.load();
  favoritesStore.seedDefaults(getFavorites().filter((item) => fs.existsSync(item.path)));

  const refreshMenu = () => Menu.setApplicationMenu(buildAppMenu({ settings: settingsStore.get(), windows }));
  settingsStore.onChange((settings) => {
    nativeTheme.themeSource = settings.theme;
    refreshMenu();
    windows.broadcast('settings:changed', settings);
  });

  const remoteService = createRemoteService({ userDataDir: app.getPath('userData'), windows });
  app.on('before-quit', () => remoteService.shutdown());

  registerIpc({ settingsStore, iconSets: createIconSetsService(), favoritesStore, windows, remoteService });
  refreshMenu();
  windows.createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) windows.createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
