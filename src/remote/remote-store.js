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
  username: null,
  passwordHash: null,
  port: 8844,
  scope: { fullDisk: false, folders: defaultFolders() },
});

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

module.exports = { createRemoteStore, PRESET_FOLDERS };
