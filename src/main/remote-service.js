const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { createRemoteStore } = require('../remote/remote-store');
const { createRemoteServer } = require('../remote/server');
const { createThumbnailService } = require('../remote/thumbnails');
const { ensureCertificate } = require('../remote/tls');
const credentials = require('../remote/credentials');

const WEB_DIR = path.join(__dirname, '..', 'remote', 'web');

// Asks macOS for an administrator password. Cancelling or a non-admin account makes osascript fail.
function confirmWithMacAuthentication() {
  return new Promise((resolve) => {
    execFile(
      'osascript',
      ['-e', 'do shell script "true" with administrator privileges with prompt "Folio needs your Mac password to turn on Remote Access."'],
      { timeout: 120000 },
      (error) => resolve(!error),
    );
  });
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

  const server = createRemoteServer({
    webDir: WEB_DIR,
    thumbnails,
    getScope: () => store.get().scope,
    verifyLogin: async (username, password) => {
      const config = store.get();
      if (!config.username || !config.passwordHash) return false;
      const userOk = username === config.username;
      const passOk = credentials.verifyPassword(password, config.passwordHash);
      return userOk && passOk;
    },
    getTls: () => ensureCertificate(path.join(userDataDir, 'remote-tls'), lanAddresses()),
    getAddresses: lanAddresses,
  });

  const status = () => {
    const config = store.get();
    const info = server.info();
    return {
      configured: Boolean(config.username && config.passwordHash),
      username: config.username,
      port: info?.port ?? config.port,
      enabled: server.isRunning(),
      urls: info?.urls ?? [],
      scope: config.scope,
      activeSessions: server.activeSessions(),
    };
  };

  const notify = () => windows?.broadcast('remote:changed', status());

  return {
    status,

    async setCredentials(username, password) {
      if (!credentials.isValidUsername(username)) {
        throw new Error('Username must be 3–32 characters: letters, numbers, dot, dash or underscore.');
      }
      if (!credentials.isValidPassword(password)) {
        throw new Error(`Password must be at least ${credentials.MIN_PASSWORD_LENGTH} characters.`);
      }
      store.update({ username, passwordHash: credentials.hashPassword(password) });
      // Changing credentials ends every open remote session.
      await server.stop();
      notify();
      return status();
    },

    async enable() {
      if (!status().configured) throw new Error('Set a username and password first.');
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

    shutdown: () => server.stop(),
  };
}

module.exports = { createRemoteService };
