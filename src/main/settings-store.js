const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const THEMES = ['system', 'light', 'dark'];

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  // Icon set id; null means "use the set marked isDefault".
  iconSet: null,
  views: { list: true, icons: true, thumbnails: true, gallery: true, columns: true },
  toolbar: {
    hidden: true,
    newFolder: true,
    refresh: true,
    copy: false,
    cut: false,
    trash: false,
    reveal: false,
    info: false,
  },
  tabs: false,
});

const pickBooleans = (source, defaults) =>
  Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => [
      key,
      typeof source?.[key] === 'boolean' ? source[key] : fallback,
    ]),
  );

// Unknown keys are dropped and bad values fall back to defaults, so a hand-edited file can't break the app.
function sanitizeSettings(raw = {}) {
  const views = pickBooleans(raw.views, DEFAULT_SETTINGS.views);
  if (!Object.values(views).some(Boolean)) views.list = true;

  return {
    theme: THEMES.includes(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme,
    iconSet: typeof raw.iconSet === 'string' && raw.iconSet ? raw.iconSet : null,
    views,
    toolbar: pickBooleans(raw.toolbar, DEFAULT_SETTINGS.toolbar),
    tabs: typeof raw.tabs === 'boolean' ? raw.tabs : DEFAULT_SETTINGS.tabs,
  };
}

// Nested groups are merged so a patch like { views: { gallery: false } } keeps the other views.
function mergeSettings(current, patch = {}) {
  return sanitizeSettings({
    ...current,
    ...patch,
    views: { ...current.views, ...patch.views },
    toolbar: { ...current.toolbar, ...patch.toolbar },
  });
}

function createSettingsStore(filePath) {
  const events = new EventEmitter();
  let settings = sanitizeSettings();

  const load = () => {
    try {
      settings = sanitizeSettings(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    } catch (err) {
      if (err.code !== 'ENOENT') console.error(`Could not read settings from ${filePath}:`, err.message);
      settings = sanitizeSettings();
    }
    return settings;
  };

  // Written to a temp file first so a crash mid-write can't leave corrupt JSON.
  const save = () => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const temp = `${filePath}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(settings, null, 2));
    fs.renameSync(temp, filePath);
  };

  const update = (patch) => {
    settings = mergeSettings(settings, patch);
    save();
    events.emit('change', settings);
    return settings;
  };

  return {
    load,
    get: () => settings,
    update,
    onChange: (listener) => events.on('change', listener),
  };
}

module.exports = { DEFAULT_SETTINGS, sanitizeSettings, mergeSettings, createSettingsStore };
