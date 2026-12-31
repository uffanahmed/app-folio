const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Top-level folders offered as checkboxes. Only the ones that exist are seeded.
const PRESET_FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Movies', 'Music'];

const defaultFolders = () => {
  const home = os.homedir();
  const presets = PRESET_FOLDERS
    .map((name) => path.join(home, name))
    .filter((dir) => fs.existsSync(dir))
    .map((dir) => ({ path: dir, enabled: false }));
  if (fs.existsSync('/Applications')) presets.push({ path: '/Applications', enabled: false });
  return presets;
};

const defaults = () => ({
  passwordHash: null,
  port: 8844,
  scope: { fullDisk: false, folders: defaultFolders() },
  bookmarks: [],
  recent: [],
  minimized: [],
  settings: normalizeSettings({}),
  tabs: normalizeTabs({}),
  shares: [],
  blockedDevices: [],
});

const MAX_BLOCKED_DEVICES = 500;

// Blocked device ids (random cookie values). IP addresses are not accepted: several devices can share one IP, so they'd block innocent devices.
function normalizeBlockedDevices(list) {
  const result = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (result.length >= MAX_BLOCKED_DEVICES) break;
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(id) || result.includes(id)) continue;
    result.push(id);
  }
  return result;
}

const MAX_SHARES = 100;
const MAX_SHARE_DAYS = 365 * 5;
const SHARE_ACCESS = ['read', 'read_upload'];

// Share links are bearer tokens kept on the Mac. Expired links are dropped on normalize.
function normalizeShares(list, now = Date.now()) {
  const result = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    if (result.length >= MAX_SHARES) break;
    if (typeof item?.token !== 'string' || !/^[A-Za-z0-9_-]{32,64}$/.test(item.token) || seen.has(item.token)) continue;
    if (typeof item.path !== 'string' || !path.isAbsolute(item.path) || item.path.length > MAX_PATH_LENGTH) continue;
    const expiresAt = item.expiresAt == null ? null : Number(item.expiresAt);
    if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= now)) continue;
    seen.add(item.token);
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 255) : '';
    result.push({
      id: typeof item.id === 'string' && item.id ? item.id.slice(0, 64) : item.token.slice(0, 12),
      token: item.token,
      path: item.path,
      name: name || path.basename(item.path) || item.path,
      isDirectory: item.isDirectory === true,
      access: SHARE_ACCESS.includes(item.access) ? item.access : 'read',
      expiresAt,
      createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : now,
    });
  }
  return result;
}

const MAX_TABS = 12;

// Tabs are folder paths ('' is the roots view). Keeps at least one tab and at most MAX_TABS.
function normalizeTabs(input) {
  const items = [];
  for (const item of Array.isArray(input?.items) ? input.items : []) {
    const folder = typeof item?.path === 'string' ? item.path : null;
    if (folder === null || folder.length > 4096) continue;
    if (folder && !folder.startsWith('/')) continue;
    items.push({ path: folder });
    if (items.length === MAX_TABS) break;
  }
  if (!items.length) items.push({ path: '' });
  const active = Number.isInteger(input?.active) ? Math.min(Math.max(input.active, 0), items.length - 1) : 0;
  return { items, active };
}

const SETTING_VIEWS = ['list', 'icons', 'thumbnails', 'columns', 'gallery'];
const SETTING_SORTS = ['name', 'modified', 'size', 'kind'];
const SETTING_THEMES = ['system', 'light', 'dark'];
const SETTING_GROUPS = ['none', 'kind', 'date'];

// Web preferences applied when Folio opens in a browser. Unknown values fall back to the defaults.
function normalizeSettings(input) {
  const source = input ?? {};
  return {
    view: SETTING_VIEWS.includes(source.view) ? source.view : 'list',
    sortKey: SETTING_SORTS.includes(source.sortKey) ? source.sortKey : 'name',
    sortDir: source.sortDir === -1 ? -1 : 1,
    showHidden: source.showHidden === true,
    theme: SETTING_THEMES.includes(source.theme) ? source.theme : 'system',
    groupBy: SETTING_GROUPS.includes(source.groupBy) ? source.groupBy : 'none',
  };
}

const MAX_BOOKMARKS = 200;
const MAX_RECENT = 15;
const MAX_MINIMIZED = 50;
const MAX_PATH_LENGTH = 4096;

// Recently opened items, newest first. Kept on the Mac so every signed-in browser shows the same list.
function normalizeRecent(list) {
  const result = [];
  const seen = new Set();
  for (const item of list) {
    if (result.length >= MAX_RECENT) break;
    if (typeof item?.path !== 'string' || !path.isAbsolute(item.path)) continue;
    if (item.path.length > MAX_PATH_LENGTH || item.path.includes('\0') || seen.has(item.path)) continue;
    seen.add(item.path);
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 255) : '';
    result.push({ path: item.path, name: name || path.basename(item.path) || item.path, isDirectory: item.isDirectory === true });
  }
  return result;
}

// Bookmarks are shared by every browser that signs in, so only absolute paths with a display name are kept.
function normalizeBookmarks(list) {
  const result = [];
  const seen = new Set();
  for (const item of list) {
    if (result.length >= MAX_BOOKMARKS) break;
    if (typeof item?.path !== 'string' || !path.isAbsolute(item.path)) continue;
    if (item.path.length > MAX_PATH_LENGTH || item.path.includes('\0') || seen.has(item.path)) continue;
    seen.add(item.path);
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 255) : '';
    result.push({ path: item.path, name: name || path.basename(item.path) || item.path });
  }
  return result;
}

// Files minimized to the preview dock, oldest first. Kept on the Mac so the dock comes back in any signed-in browser.
function normalizeMinimized(list) {
  const result = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    if (result.length >= MAX_MINIMIZED) break;
    if (typeof item?.path !== 'string' || !path.isAbsolute(item.path)) continue;
    if (item.path.length > MAX_PATH_LENGTH || item.path.includes('\0') || seen.has(item.path)) continue;
    seen.add(item.path);
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 255) : '';
    const kind = typeof item.kind === 'string' && /^[a-z]{1,20}$/.test(item.kind) ? item.kind : 'file';
    result.push({ path: item.path, name: name || path.basename(item.path) || item.path, kind, isDirectory: item.isDirectory === true });
  }
  return result;
}

// Persists remote access config only. The server itself is never started from disk, so a restart needs an explicit enable.
function createRemoteStore(file) {
  let state = null;

  const write = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, file);
  };

  const load = () => {
    if (state) return state;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      state = { ...defaults(), ...raw, scope: { ...defaults().scope, ...raw.scope } };
    } catch {
      state = defaults();
    }
    return state;
  };

  return {
    get: () => structuredClone(load()),
    update(patch) {
      load();
      state = { ...state, ...patch };
      write();
      return structuredClone(state);
    },
    updateScope(scope) {
      load();
      state = { ...state, scope: { ...state.scope, ...scope } };
      write();
      return structuredClone(state.scope);
    },
  };
}

module.exports = { createRemoteStore, MAX_SHARE_DAYS, MAX_SHARES, normalizeBlockedDevices, normalizeBookmarks, normalizeMinimized, normalizeRecent, normalizeSettings, normalizeShares, normalizeTabs, PRESET_FOLDERS };
