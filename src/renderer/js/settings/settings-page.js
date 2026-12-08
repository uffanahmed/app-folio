import { api } from '../api.js';
import { mountIcons } from '../ui/icons.js';
import { mediaUrl } from '../utils/media.js';
import { pickIconSet } from '../utils/icon-resolver.js';
import { applyAppearance, loadColorSchemes } from '../utils/color-schemes.js';
import { SHORTCUT_ACTIONS, comboFromEvent, formatCombo, isMacPlatform, normalizeCombo } from '../utils/shortcuts.js';

const VIEW_OPTIONS = [
  ['list', 'List view', 'Rows with name, date and size columns.'],
  ['icons', 'Icon view', 'A grid of large file and folder icons.'],
  ['thumbnails', 'Thumbnail view', 'Image and video thumbnails with adjustable size.'],
  ['gallery', 'Gallery view', 'A large preview with a filmstrip of items below.'],
  ['columns', 'Column view', 'Browse nested folders side by side.'],
];

const DENSITY_OPTIONS = [
  ['comfortable', 'Comfortable', 'More space between items.'],
  ['default', 'Default', 'Balanced spacing for everyday browsing.'],
  ['compact', 'Compact', 'Fit more items on screen.'],
];

const THUMB_SIZES = [
  [64, 'Small'],
  [96, 'Medium'],
  [128, 'Large'],
  [192, 'Huge'],
  [256, 'Extra Large'],
];

const TOOLBAR_OPTIONS = [
  ['search', 'Search', 'Open the advanced search panel for the current folder (⌘F).'],
  ['hidden', 'Show hidden files', 'Toggle files and folders whose names start with a dot.'],
  ['newFolder', 'New folder', 'Create a folder in the current location.'],
  ['refresh', 'Refresh', 'Reload the current folder.'],
  ['copy', 'Copy', 'Copy the selected files or folders.'],
  ['cut', 'Cut', 'Cut the selected files or folders to move them.'],
  ['duplicate', 'Duplicate', 'Make a copy of the selected files or folders next to the originals (⌘D).'],
  ['trash', 'Move to Trash', 'Move the selected files or folders to the Trash.'],
  ['reveal', 'Reveal in Finder', 'Show the selection (or current folder) in Finder.'],
  ['info', 'Info', 'Toggle a side panel with details about the selected item.'],
];

// Keys shown in each set's preview strip, in order of preference.
const PREVIEW_KEYS = ['folder', 'file', 'png', 'jpg', 'mp4', 'mp3', 'pdf', 'zip', 'js', 'json', 'txt'];

const $ = (id) => document.getElementById(id);

let settings = null;
let iconSets = { sets: [], errors: [] };
let colorSchemes = { schemes: [], errors: [] };

const update = async (patch) => {
  settings = await api.updateSettings(patch);
  render();
};

const checkRow = ({ key, title, description, checked, disabled, onChange }) => {
  const label = document.createElement('label');
  label.className = 'toggle-row';
  label.classList.toggle('disabled', disabled);

  const text = document.createElement('span');
  const titleNode = document.createElement('span');
  titleNode.className = 'toggle-title';
  titleNode.textContent = title;
  const desc = document.createElement('span');
  desc.className = 'toggle-desc';
  desc.textContent = description;
  text.append(titleNode, desc);

  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'switch';
  input.dataset.key = key;
  input.checked = checked;
  input.disabled = disabled;
  input.addEventListener('change', () => onChange(input.checked));

  label.append(text, input);
  return label;
};

const renderTheme = () => {
  document.querySelectorAll('.theme-card').forEach((card) => {
    const active = card.dataset.theme === settings.theme;
    card.classList.toggle('active', active);
    card.setAttribute('aria-checked', String(active));
  });
};

const choiceCard = ({ value, title, description, selected, group }) => {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'choice-card';
  card.classList.toggle('active', selected);
  card.dataset.value = value;
  card.setAttribute('role', 'radio');
  card.setAttribute('aria-checked', String(selected));

  const heading = document.createElement('span');
  heading.className = 'toggle-title';
  heading.textContent = title;
  const detail = document.createElement('span');
  detail.className = 'toggle-desc';
  detail.textContent = description;
  card.append(heading, detail);
  card.addEventListener('click', () => update({ [group]: value }));
  return card;
};

const renderDensity = () => {
  $('density-cards').replaceChildren(
    ...DENSITY_OPTIONS.map(([value, title, description]) =>
      choiceCard({ value, title, description, selected: settings.density === value, group: 'density' }),
    ),
  );
};

const colorSchemeCard = (scheme) => {
  const selectedScheme = colorSchemes.schemes.find((item) => item.id === settings.colorScheme) ?? colorSchemes.schemes[0];
  const selected = selectedScheme?.id === scheme.id;
  const appearance = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'color-scheme-card';
  card.classList.toggle('active', selected);
  card.setAttribute('role', 'radio');
  card.setAttribute('aria-checked', String(selected));

  const head = document.createElement('span');
  head.className = 'color-scheme-head';
  const name = document.createElement('span');
  name.className = 'toggle-title';
  name.textContent = scheme.label;
  const swatches = document.createElement('span');
  swatches.className = 'color-scheme-swatches';
  for (const key of ['primary', 'secondary']) {
    const swatch = document.createElement('span');
    swatch.className = 'color-swatch';
    swatch.title = `${key[0].toUpperCase()}${key.slice(1)}: ${scheme.colors[appearance][key]}`;
    swatch.style.setProperty('--swatch-color', scheme.colors[appearance][key]);
    swatches.append(swatch);
  }
  head.append(name, swatches);

  const description = document.createElement('span');
  description.className = 'toggle-desc';
  description.textContent = scheme.description;
  card.append(head, description);
  card.addEventListener('click', () => update({ colorScheme: scheme.id }));
  return card;
};

const renderColorSchemes = () => {
  $('color-scheme-list').replaceChildren(...colorSchemes.schemes.map(colorSchemeCard));
  const errors = $('color-scheme-errors');
  errors.hidden = colorSchemes.errors.length === 0;
  errors.replaceChildren(...colorSchemes.errors.map((message) => {
    const p = document.createElement('p');
    p.textContent = message;
    return p;
  }));
};

const renderAppearance = () => {
  renderTheme();
  renderDensity();
  renderColorSchemes();
  applyAppearance(settings, colorSchemes.schemes);
};

const previewStrip = (set) => {
  const strip = document.createElement('div');
  strip.className = 'icon-strip';
  const keys = PREVIEW_KEYS.filter((key) => set.icons[key]).slice(0, 7);
  strip.append(
    ...keys.map((key) => {
      const img = document.createElement('img');
      img.src = mediaUrl(set.icons[key]);
      img.alt = key;
      img.title = key;
      return img;
    }),
  );
  if (keys.length === 0) strip.textContent = 'No icons';
  return strip;
};

const badge = (text, variant) => {
  const node = document.createElement('span');
  node.className = `badge ${variant}`;
  node.textContent = text;
  return node;
};

const iconSetCard = (set, selected) => {
  const card = document.createElement('button');
  card.className = 'icon-set';
  card.classList.toggle('active', selected);
  card.setAttribute('role', 'radio');
  card.setAttribute('aria-checked', String(selected));

  const radio = document.createElement('span');
  radio.className = 'radio';

  const head = document.createElement('div');
  head.className = 'icon-set-head';
  const name = document.createElement('span');
  name.className = 'icon-set-name';
  name.textContent = set.label;
  head.append(name);
  if (set.isDefault) head.append(badge('Default', 'accent'));
  head.append(badge(set.source === 'user' ? 'Custom' : 'Built-in', 'muted'));

  const count = document.createElement('span');
  count.className = 'icon-set-count';
  const total = Object.keys(set.icons).length;
  count.textContent = `${total} icon${total === 1 ? '' : 's'}`;

  const body = document.createElement('div');
  body.className = 'icon-set-body';
  body.append(head, previewStrip(set), count);

  card.append(radio, body);
  card.addEventListener('click', () => update({ iconSet: set.id }));
  return card;
};

const renderIconSets = () => {
  const active = pickIconSet(iconSets.sets, settings.iconSet);
  $('icon-set-list').replaceChildren(...iconSets.sets.map((set) => iconSetCard(set, set.id === active?.id)));

  const errors = $('icon-set-errors');
  errors.hidden = iconSets.errors.length === 0;
  errors.replaceChildren(
    ...iconSets.errors.map((message) => {
      const p = document.createElement('p');
      p.textContent = message;
      return p;
    }),
  );
};

const renderViews = () => {
  const enabledCount = Object.values(settings.views).filter(Boolean).length;
  $('view-checks').replaceChildren(
    ...VIEW_OPTIONS.map(([key, title, description]) => {
      const checked = settings.views[key];
      return checkRow({
        key,
        title,
        // The last enabled view cannot be turned off, otherwise nothing could be shown.
        description: checked && enabledCount === 1 ? `${description} At least one view must stay enabled.` : description,
        checked,
        disabled: checked && enabledCount === 1,
        onChange: (value) => update({ views: { [key]: value } }),
      });
    }),
  );

  const behavior = settings.folderViewBehavior;
  document.querySelectorAll('.view-behavior-option').forEach((button) => {
    const active = button.dataset.behavior === behavior;
    button.classList.toggle('active', active);
    button.setAttribute('aria-checked', String(active));
  });

  const modeSelect = $('default-view-mode');
  modeSelect.replaceChildren(
    ...VIEW_OPTIONS.map(([key, title]) => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = title;
      option.disabled = !settings.views[key];
      return option;
    }),
  );
  modeSelect.value = settings.defaultView.mode;
  const controlsDisabled = behavior !== 'default';
  const thumbSelect = $('default-thumb-size');
  thumbSelect.replaceChildren(...THUMB_SIZES.map(([value, label]) => {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = label;
    return option;
  }));
  modeSelect.disabled = controlsDisabled;
  thumbSelect.disabled = controlsDisabled || settings.defaultView.mode !== 'thumbnails';
  thumbSelect.value = String(settings.defaultView.thumbSize);
  $('default-thumb-size-row').classList.toggle('disabled', controlsDisabled || settings.defaultView.mode !== 'thumbnails');
};

const SORT_OPTIONS = [['name', 'Name'], ['createdMs', 'Date Created'], ['modifiedMs', 'Date Modified'], ['size', 'Size']];
const GROUP_OPTIONS = [['none', 'None'], ['type', 'Type'], ['size', 'Size'], ['created', 'Date Created'], ['modified', 'Date Modified']];
const ORDER_OPTIONS = [['asc', 'Ascending'], ['desc', 'Descending']];

const fillSelect = (id, options, value, disabled) => {
  const select = $(id);
  select.replaceChildren(...options.map(([key, label]) => {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = label;
    return option;
  }));
  select.value = value;
  select.disabled = disabled;
};

const renderMediaFolders = () => {
  const media = settings.mediaFolders;
  $('media-toggle').checked = media.enabled;
  const options = [['gallery', 'Gallery view'], ['thumbnails', 'Thumbnail view']].filter(([key]) => settings.views[key]);
  fillSelect('media-view', options, media.view, !media.enabled);
};

const renderSorting = () => {
  const sort = settings.defaultSort;
  document.querySelectorAll('.sort-behavior-option').forEach((button) => {
    const active = button.dataset.sortBehavior === settings.folderSortBehavior;
    button.classList.toggle('active', active);
    button.setAttribute('aria-checked', String(active));
  });
  const disabled = settings.folderSortBehavior !== 'default';
  fillSelect('default-sort-key', SORT_OPTIONS, sort.key, disabled);
  fillSelect('default-sort-order', ORDER_OPTIONS, sort.desc ? 'desc' : 'asc', disabled);
  fillSelect('default-group-key', GROUP_OPTIONS, sort.groupKey, disabled);
  fillSelect('default-group-order', ORDER_OPTIONS, sort.groupDesc ? 'desc' : 'asc', disabled || sort.groupKey === 'none');
};

const renderToolbar = () => {
  $('toolbar-checks').replaceChildren(
    ...TOOLBAR_OPTIONS.map(([key, title, description]) =>
      checkRow({
        key,
        title,
        description,
        checked: settings.toolbar[key],
        disabled: false,
        onChange: (value) => update({ toolbar: { [key]: value } }),
      }),
    ),
  );
};

const MODIFIER_KEYS = ['Shift', 'Control', 'Alt', 'Meta', 'OS'];
const MAX_COMBOS_PER_ACTION = 10;
let recordingActionId = null;
let recordingListener = null;

const shortcutError = (message = '') => {
  const el = $('shortcut-error');
  el.textContent = message;
  el.hidden = !message;
};

const combosFor = (action) => {
  const custom = settings.keyboard?.bindings?.[action.id];
  const combos = Array.isArray(custom) ? custom : action.defaults;
  return combos.map(normalizeCombo).filter(Boolean);
};

const isCustomized = (action) => Array.isArray(settings.keyboard?.bindings?.[action.id]);

const saveCombos = (action, combos) => {
  shortcutError();
  return update({ keyboard: { bindings: { [action.id]: combos } } });
};

const stopRecording = () => {
  if (recordingListener) document.removeEventListener('keydown', recordingListener, true);
  recordingListener = null;
  recordingActionId = null;
};

const onRecordedCombo = (action, combo) => {
  const owner = SHORTCUT_ACTIONS.find((other) => other !== action && combosFor(other).includes(combo));
  if (owner) {
    shortcutError(`${formatCombo(combo)} is already used by "${owner.label}".`);
    return;
  }
  const current = combosFor(action);
  if (current.includes(combo)) return shortcutError(`${formatCombo(combo)} is already set for this action.`);
  if (current.length >= MAX_COMBOS_PER_ACTION) {
    shortcutError(`An action can have up to ${MAX_COMBOS_PER_ACTION} shortcuts.`);
    return;
  }
  saveCombos(action, [...current, combo]);
};

const startRecording = (action) => {
  stopRecording();
  shortcutError();
  recordingActionId = action.id;
  recordingListener = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      stopRecording();
      renderShortcuts();
      return;
    }
    const combo = comboFromEvent(event);
    if (!combo) {
      if (!MODIFIER_KEYS.includes(event.key)) {
        shortcutError(`Use a supported key, optionally with ${isMacPlatform() ? 'Cmd' : 'Ctrl'}, Shift or Alt.`);
      }
      return;
    }
    stopRecording();
    onRecordedCombo(action, combo);
  };
  document.addEventListener('keydown', recordingListener, true);
  renderShortcuts();
};

const shortcutChip = (action, combo) => {
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'shortcut-chip';
  chip.title = 'Remove shortcut';
  chip.setAttribute('aria-label', `Remove ${formatCombo(combo)} from ${action.label}`);
  chip.textContent = `${formatCombo(combo)} ×`;
  chip.addEventListener('click', () => {
    stopRecording();
    saveCombos(action, combosFor(action).filter((item) => item !== combo));
  });
  return chip;
};

const shortcutRow = (action) => {
  const row = document.createElement('div');
  row.className = 'shortcut-row';

  const label = document.createElement('span');
  label.className = 'shortcut-label';
  label.textContent = action.label;

  const combos = document.createElement('div');
  combos.className = 'shortcut-combos';
  combos.append(...combosFor(action).map((combo) => shortcutChip(action, combo)));

  const recording = recordingActionId === action.id;
  const add = document.createElement('button');
  add.type = 'button';
  add.className = `btn shortcut-add${recording ? ' recording' : ''}`;
  add.textContent = recording ? 'Press keys… (Esc to cancel)' : 'Add shortcut';
  add.addEventListener('click', () => {
    if (recordingActionId === action.id) {
      stopRecording();
      renderShortcuts();
    } else {
      startRecording(action);
    }
  });

  const actions = document.createElement('div');
  actions.className = 'shortcut-actions';
  actions.append(add);
  if (isCustomized(action)) {
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'btn';
    reset.textContent = 'Reset';
    reset.addEventListener('click', () => {
      stopRecording();
      saveCombos(action, null);
    });
    actions.append(reset);
  }

  row.append(label, combos, actions);
  return row;
};

const renderShortcuts = () => {
  $('shortcut-list').replaceChildren(...SHORTCUT_ACTIONS.map(shortcutRow));
};

const renderVideoPreview = () => {
  const preview = settings.videoPreview;
  $('video-preview-toggle').checked = preview.enabled;
  const modes = $('video-preview-modes');
  modes.classList.toggle('disabled', !preview.enabled);
  modes.querySelectorAll('[data-video-mode]').forEach((card) => {
    const active = card.dataset.videoMode === preview.mode;
    card.classList.toggle('active', active);
    card.setAttribute('aria-checked', String(active));
    card.disabled = !preview.enabled;
  });
};

const renderHiddenStyle = () => {
  $('hidden-style-cards').querySelectorAll('[data-hidden-style]').forEach((card) => {
    const active = card.dataset.hiddenStyle === settings.hiddenStyle;
    card.classList.toggle('active', active);
    card.setAttribute('aria-checked', String(active));
  });
};

const formatBytes = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
};

const renderCacheSize = async () => {
  const bytes = await api.previewCacheSize();
  $('preview-cache-size').textContent = formatBytes(bytes);
};

const render = () => {
  renderAppearance();
  renderIconSets();
  renderViews();
  renderVideoPreview();
  renderHiddenStyle();
  renderSorting();
  renderMediaFolders();
  renderToolbar();
  renderShortcuts();
  $('tabs-toggle').checked = settings.tabs;
  $('selection-checkbox-toggle').checked = settings.selectionCheckbox;
  $('folder-mosaic-toggle').checked = settings.folderMosaic;
  $('tab-path-toggle').checked = settings.tabPath;
  void renderCacheSize();
};

const showSection = (name) => {
  document.querySelectorAll('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.section === name));
  document.querySelectorAll('.panel').forEach((panel) => {
    panel.hidden = panel.id !== `section-${name}`;
  });
};

const bind = () => {
  document.querySelectorAll('.nav-item').forEach((btn) => btn.addEventListener('click', () => showSection(btn.dataset.section)));
  document.querySelectorAll('.theme-card').forEach((card) => card.addEventListener('click', () => update({ theme: card.dataset.theme })));
  document.querySelectorAll('.view-behavior-option').forEach((button) =>
    button.addEventListener('click', () => update({ folderViewBehavior: button.dataset.behavior })),
  );
  $('default-view-mode').addEventListener('change', (event) =>
    update({ defaultView: { mode: event.target.value } }),
  );
  $('default-thumb-size').addEventListener('change', (event) =>
    update({ defaultView: { thumbSize: Number(event.target.value) } }),
  );
  document.querySelectorAll('.sort-behavior-option').forEach((button) =>
    button.addEventListener('click', () => update({ folderSortBehavior: button.dataset.sortBehavior })),
  );
  $('default-sort-key').addEventListener('change', (e) => update({ defaultSort: { key: e.target.value } }));
  $('default-sort-order').addEventListener('change', (e) => update({ defaultSort: { desc: e.target.value === 'desc' } }));
  $('default-group-key').addEventListener('change', (e) => update({ defaultSort: { groupKey: e.target.value } }));
  $('default-group-order').addEventListener('change', (e) => update({ defaultSort: { groupDesc: e.target.value === 'desc' } }));
  $('media-toggle').addEventListener('change', (e) => update({ mediaFolders: { enabled: e.target.checked } }));
  $('media-view').addEventListener('change', (e) => update({ mediaFolders: { view: e.target.value } }));
  $('tabs-toggle').addEventListener('change', (e) => update({ tabs: e.target.checked }));
  $('tab-path-toggle').addEventListener('change', (e) => update({ tabPath: e.target.checked }));
  $('selection-checkbox-toggle').addEventListener('change', (e) => update({ selectionCheckbox: e.target.checked }));
  $('folder-mosaic-toggle').addEventListener('change', (e) => update({ folderMosaic: e.target.checked }));
  $('video-preview-toggle').addEventListener('change', (e) => update({ videoPreview: { enabled: e.target.checked } }));
  document.querySelectorAll('[data-video-mode]').forEach((card) =>
    card.addEventListener('click', () => update({ videoPreview: { mode: card.dataset.videoMode } })),
  );
  document.querySelectorAll('[data-hidden-style]').forEach((card) =>
    card.addEventListener('click', () => update({ hiddenStyle: card.dataset.hiddenStyle })),
  );
  $('btn-open-icon-folder').addEventListener('click', () => api.openIconSetsFolder());
  $('btn-reload-icons').addEventListener('click', async () => {
    iconSets = await api.reloadIconSets();
    render();
  });
  $('btn-clear-cache').addEventListener('click', async () => {
    const button = $('btn-clear-cache');
    button.disabled = true;
    try {
      await api.clearPreviewCache($('cache-clear-range').value);
    } finally {
      button.disabled = false;
    }
    await renderCacheSize();
  });
  api.onPreviewCacheCleared(() => void renderCacheSize());
  $('btn-open-cache-folder').addEventListener('click', () => api.openPreviewCacheFolder());
  // Developer-only button: stays hidden in distributed builds.
  api.isDevMode().then((devMode) => {
    $('btn-open-cache-folder').hidden = !devMode;
  });
  $('btn-reset-shortcuts').addEventListener('click', () => {
    stopRecording();
    const bindings = Object.fromEntries(SHORTCUT_ACTIONS.map((action) => [action.id, null]));
    shortcutError();
    update({ keyboard: { bindings } });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') window.close();
  });

  // Another window (or a menu) may change settings too; stay in sync.
  api.onSettingsChanged((next) => {
    settings = next;
    render();
  });
  api.onIconSetsChanged((next) => {
    iconSets = next;
    render();
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    applyAppearance(settings, colorSchemes.schemes);
    renderColorSchemes();
  });
};

const init = async () => {
  mountIcons();
  [settings, iconSets, colorSchemes] = await Promise.all([
    api.getSettings(),
    api.listIconSets(),
    loadColorSchemes(),
  ]);
  bind();
  render();
};

init();
