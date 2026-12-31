const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { systemPreferences } = require('electron');
const { createRemoteStore, normalizeBlockedDevices, normalizeBookmarks, normalizeMinimized, normalizeRecent, normalizeSettings, normalizeShares, normalizeTabs } = require('../remote/remote-store');
const { createRemoteServer } = require('../remote/server');
const { createFolioTrash } = require('../remote/folio-trash');
const { createThumbnailService } = require('../remote/thumbnails');
const { ensureCertificate } = require('../remote/tls');
const { createActivityLog } = require('../remote/activity-log');
const credentials = require('../remote/credentials');

const UNLOCK_WINDOW_MS = 5 * 60 * 1000;

const WEB_DIR = path.join(__dirname, '..', 'remote', 'web');

function askMacPassword(prompt) {
  const script = `do shell script "true" with administrator privileges with prompt "${prompt}"`;
  return new Promise((resolve) => {
    execFile('osascript', ['-e', script], { timeout: 120000 }, (error) => resolve(!error));
  });
}

// Uses Touch ID when this Mac has it set up. If Touch ID is cancelled, locked out or unavailable, falls back to the password prompt.
// Touch ID only confirms the person at the keyboard, so admin-only actions pass { biometric: false } to keep the password prompt.
async function confirmWithMacAuthentication(prompt = 'Folio needs your Mac password to turn on Remote Access.', { biometric = true } = {}) {
  if (biometric && process.platform === 'darwin' && systemPreferences.canPromptTouchID()) {
    try {
      await systemPreferences.promptTouchID(prompt);
      return true;
    } catch {
      // Fall through to the password prompt.
    }
  }
  return askMacPassword(prompt);
}

function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((iface) => iface && iface.family === 'IPv4' && !iface.internal)
    .map((iface) => iface.address);
}

// Resolves folder paths to their real location and drops duplicates, so symlinks can't create a second entry.
async function normalizeScope(scope) {
  const folders = [];
  for (const folder of scope.folders) {
    if (!path.isAbsolute(folder.path)) throw new Error('Folders must be absolute paths.');
    const real = await fsp.realpath(folder.path).catch(() => null);
    if (!real || !(await fsp.stat(real)).isDirectory()) throw new Error(`Not a folder: ${folder.path}`);
    if (!folders.some((existing) => existing.path === real)) folders.push({ path: real, enabled: folder.enabled });
  }
  return { fullDisk: scope.fullDisk, folders };
}

function createRemoteService({ userDataDir, windows }) {
  const store = createRemoteStore(path.join(userDataDir, 'remote-access.json'));
  const thumbnails = createThumbnailService(path.join(userDataDir, 'remote-thumbnails'));
  const activity = createActivityLog(path.join(userDataDir, 'remote-activity.json'));

  // Browsing can trigger many entries in a second, so the window gets at most one update per second.
  let historyTimer = null;
  const notifyHistory = () => {
    if (historyTimer) return;
    historyTimer = setTimeout(() => {
      historyTimer = null;
      windows?.broadcast('remote:history-changed', activity.list());
    }, 1000);
  };

  const server = createRemoteServer({
    webDir: WEB_DIR,
    thumbnails,
    recordActivity: (entry) => {
      activity.add(entry);
      notifyHistory();
    },
    getScope: () => store.get().scope,
    verifyLogin: async (password) => {
      const config = store.get();
      if (!config.passwordHash) return false;
      return credentials.verifyPassword(password, config.passwordHash);
    },
    getTls: () => ensureCertificate(path.join(userDataDir, 'remote-tls'), lanAddresses()),
    getAddresses: lanAddresses,
    trash: createFolioTrash(path.join(userDataDir, 'remote-trash')),
    getBookmarks: () => store.get().bookmarks,
    setBookmarks: (list) => {
      const bookmarks = normalizeBookmarks(list);
      store.update({ bookmarks });
      return bookmarks;
    },
    getSettings: () => store.get().settings,
    setSettings: (input) => {
      const settings = normalizeSettings(input);
      store.update({ settings });
      return settings;
    },
    getTabs: () => store.get().tabs,
    setTabs: (input) => {
      const tabs = normalizeTabs(input);
      store.update({ tabs });
      return tabs;
    },
    getShares: () => store.get().shares,
    setShares: (list) => {
      const shares = normalizeShares(list);
      store.update({ shares });
      return shares;
    },
    getRecent: () => store.get().recent,
    addRecent: (item) => {
      const recent = normalizeRecent([item, ...store.get().recent.filter((entry) => entry.path !== item.path)]);
      store.update({ recent });
      return recent;
    },
    clearRecent: () => {
      store.update({ recent: [] });
      return [];
    },
    getMinimized: () => store.get().minimized,
    setMinimized: (list) => {
      const minimized = normalizeMinimized(list);
      store.update({ minimized });
      return minimized;
    },
    getBlockedDevices: () => store.get().blockedDevices,
    setBlockedDevices: (list) => {
      const blockedDevices = normalizeBlockedDevices(list);
      store.update({ blockedDevices });
      return blockedDevices;
    },
    onDevicesChanged: () => notify(),
  });

  // Once a password is saved it stays locked. Changing it needs a Mac admin unlock that lasts a few minutes.
  let unlockedUntil = 0;
  const isUnlocked = () => Date.now() < unlockedUntil;

  const status = () => {
    const config = store.get();
    const info = server.info();
    const configured = Boolean(config.passwordHash);
    return {
      configured,
      unlocked: configured && isUnlocked(),
      port: info?.port ?? config.port,
      enabled: server.isRunning(),
      urls: info?.urls ?? [],
      scope: config.scope,
      activeSessions: server.activeSessions(),
      devices: server.devices(),
    };
  };

  const notify = () => windows?.broadcast('remote:changed', status());

  return {
    status,

    async blockDevice(id) {
      const [clean] = normalizeBlockedDevices([id]);
      if (!clean) throw new Error('Unknown device.');
      server.blockDevice(clean);
      return status();
    },

    unblockDevice(id) {
      server.unblockDevice(id);
      return status();
    },

    async unlockCredentials() {
      if (!status().configured) return status();
      if (!(await confirmWithMacAuthentication('Folio needs your Mac password to change the Remote Access password.'))) {
        throw new Error('Mac authentication was cancelled or failed.');
      }
      unlockedUntil = Date.now() + UNLOCK_WINDOW_MS;
      notify();
      return status();
    },

    async setCredentials(password) {
      if (!credentials.isValidPassword(password)) {
        throw new Error(`Password must be at least ${credentials.MIN_PASSWORD_LENGTH} characters.`);
      }
      if (status().configured && !isUnlocked()) {
        throw new Error('Unlock the password with your Mac password before changing it.');
      }
      store.update({ passwordHash: credentials.hashPassword(password) });
      unlockedUntil = 0;
      // Changing the password ends every open remote session.
      await server.stop();
      notify();
      return status();
    },

    async enable() {
      if (!status().configured) throw new Error('Set a password first.');
      if (server.isRunning()) return status();
      if (!(await confirmWithMacAuthentication())) throw new Error('Mac authentication was cancelled or failed.');
      await server.start(store.get().port);
      notify();
      return status();
    },

    async disable() {
      await server.stop();
      notify();
      return status();
    },

    async updateScope(scope) {
      store.updateScope(await normalizeScope(scope));
      notify();
      return status();
    },

    async clearHistory() {
      // Same Mac admin check as enabling Remote Access, so only an admin can erase the audit trail.
      if (!(await confirmWithMacAuthentication('Folio needs your Mac password to clear Remote Access history.', { biometric: false }))) {
        throw new Error('Mac authentication was cancelled or failed.');
      }
      activity.clear();
      activity.add({ action: 'History cleared', detail: '', at: Date.now(), sessionKey: null, ip: null, device: null });
      notifyHistory();
      return activity.list();
    },

    history: () => activity.list(),

    shutdown: () => server.stop(),
  };
}

module.exports = { createRemoteService };
