const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const THEMES = ['system', 'light', 'dark'];
const DENSITIES = ['comfortable', 'default', 'compact'];
const VIEW_MODES = ['list', 'icons', 'thumbnails', 'gallery', 'columns'];
const THUMB_SIZES = [64, 96, 128, 192, 256];
const FOLDER_VIEW_BEHAVIORS = ['default', 'last'];
const SORT_KEYS = ['name', 'createdMs', 'modifiedMs', 'size'];
const VIDEO_PREVIEW_MODES = ['hover', 'scrub'];
const GROUP_KEYS = ['none', 'type', 'size', 'created', 'modified'];
const HIDDEN_STYLES = ['transparent', 'solid', 'eye'];

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  density: 'default',
  colorScheme: 'macos-default',
  folderViewBehavior: 'last',
  defaultView: { mode: 'list', thumbSize: 128 },
  mediaFolders: { enabled: false, view: 'gallery' },
  folderSortBehavior: 'last',
  defaultSort: { key: 'name', desc: false, groupKey: 'none', groupDesc: false },
  // Icon set id; null means "use the set marked isDefault".
  iconSet: null,
  views: { list: true, icons: true, thumbnails: true, gallery: true, columns: true },
  // Shows checkboxes for multi-select in list, icon, and thumbnail views instead of requiring Cmd/Ctrl-click.
  selectionCheckbox: false,
  // Folders where at least 80% of files are media show a mosaic of their pictures and videos as the folder icon.
  folderMosaic: false,
  // How dotfiles look when they are shown: faded ('transparent'), full-strength but muted ('solid'), or with an eye badge ('eye').
  hiddenStyle: 'transparent',
  toolbar: {
    search: true,
    hidden: true,
    newFolder: true,
    refresh: true,
    copy: false,
    cut: false,
    duplicate: false,
    trash: false,
    reveal: false,
    info: false,
  },
  tabs: false,
  // Shows the folder path under each tab name.
  tabPath: false,
  // Quick video preview on thumbnail/icon views. mode: 'hover' (autoplay muted) or 'scrub' (pointer x seeks through the video).
  videoPreview: { enabled: false, mode: 'hover' },
  // Keyboard shortcut overrides by action id; see the renderer's utils/shortcuts.js for defaults.
  keyboard: { bindings: {} },
});

const pickBooleans = (source, defaults) =>
  Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => [
      key,
      typeof source?.[key] === 'boolean' ? source[key] : fallback,
    ]),
  );

// Keyboard bindings are only stored when the user changes them; the renderer owns the defaults and validation.
// Each action maps to a list of shortcut strings. An action left out (or set to null) uses its default.
const sanitizeBindings = (raw) => {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(
    Object.entries(raw)
      .filter(([action, combos]) => /^[A-Za-z]+$/.test(action) && Array.isArray(combos))
      .map(([action, combos]) => [action, combos.filter((combo) => typeof combo === 'string' && combo.length <= 40).slice(0, 10)]),
  );
};

// Unknown keys are dropped and bad values fall back to defaults, so a hand-edited file can't break the app.
function sanitizeSettings(raw = {}) {
  const views = pickBooleans(raw.views, DEFAULT_SETTINGS.views);
  if (!Object.values(views).some(Boolean)) views.list = true;
  const defaultMode = VIEW_MODES.includes(raw.defaultView?.mode) && views[raw.defaultView.mode]
    ? raw.defaultView.mode
    : VIEW_MODES.find((mode) => views[mode]);

  return {
    theme: THEMES.includes(raw.theme) ? raw.theme : DEFAULT_SETTINGS.theme,
    density: DENSITIES.includes(raw.density) ? raw.density : DEFAULT_SETTINGS.density,
    colorScheme: typeof raw.colorScheme === 'string' && raw.colorScheme ? raw.colorScheme : DEFAULT_SETTINGS.colorScheme,
    folderViewBehavior: FOLDER_VIEW_BEHAVIORS.includes(raw.folderViewBehavior)
      ? raw.folderViewBehavior
      : DEFAULT_SETTINGS.folderViewBehavior,
    defaultView: {
      mode: defaultMode,
      thumbSize: THUMB_SIZES.includes(raw.defaultView?.thumbSize)
        ? raw.defaultView.thumbSize
        : DEFAULT_SETTINGS.defaultView.thumbSize,
    },
    mediaFolders: {
      enabled: raw.mediaFolders?.enabled === true,
      view: ['gallery', 'thumbnails'].includes(raw.mediaFolders?.view) ? raw.mediaFolders.view : DEFAULT_SETTINGS.mediaFolders.view,
    },
    folderSortBehavior: FOLDER_VIEW_BEHAVIORS.includes(raw.folderSortBehavior)
      ? raw.folderSortBehavior
      : DEFAULT_SETTINGS.folderSortBehavior,
    defaultSort: {
      key: SORT_KEYS.includes(raw.defaultSort?.key) ? raw.defaultSort.key : DEFAULT_SETTINGS.defaultSort.key,
      desc: raw.defaultSort?.desc === true,
      groupKey: GROUP_KEYS.includes(raw.defaultSort?.groupKey) ? raw.defaultSort.groupKey : DEFAULT_SETTINGS.defaultSort.groupKey,
      groupDesc: raw.defaultSort?.groupDesc === true,
    },
    iconSet: typeof raw.iconSet === 'string' && raw.iconSet ? raw.iconSet : null,
    views,
    selectionCheckbox: typeof raw.selectionCheckbox === 'boolean' ? raw.selectionCheckbox : DEFAULT_SETTINGS.selectionCheckbox,
    folderMosaic: typeof raw.folderMosaic === 'boolean' ? raw.folderMosaic : DEFAULT_SETTINGS.folderMosaic,
    hiddenStyle: HIDDEN_STYLES.includes(raw.hiddenStyle) ? raw.hiddenStyle : DEFAULT_SETTINGS.hiddenStyle,
    toolbar: pickBooleans(raw.toolbar, DEFAULT_SETTINGS.toolbar),
    tabs: typeof raw.tabs === 'boolean' ? raw.tabs : DEFAULT_SETTINGS.tabs,
    tabPath: typeof raw.tabPath === 'boolean' ? raw.tabPath : DEFAULT_SETTINGS.tabPath,
    videoPreview: {
      enabled: raw.videoPreview?.enabled === true,
      mode: VIDEO_PREVIEW_MODES.includes(raw.videoPreview?.mode) ? raw.videoPreview.mode : DEFAULT_SETTINGS.videoPreview.mode,
    },
    keyboard: { bindings: sanitizeBindings(raw.keyboard?.bindings) },
  };
}

// Nested groups are merged so a patch like { views: { gallery: false } } keeps the other views.
function mergeSettings(current, patch = {}) {
  return sanitizeSettings({
    ...current,
    ...patch,
    views: { ...current.views, ...patch.views },
    toolbar: { ...current.toolbar, ...patch.toolbar },
    defaultView: { ...current.defaultView, ...patch.defaultView },
    defaultSort: { ...current.defaultSort, ...patch.defaultSort },
    mediaFolders: { ...current.mediaFolders, ...patch.mediaFolders },
    videoPreview: { ...current.videoPreview, ...patch.videoPreview },
    keyboard: { ...current.keyboard, ...patch.keyboard, bindings: { ...current.keyboard.bindings, ...patch.keyboard?.bindings } },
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
