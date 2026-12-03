import { api } from '../api.js';
import { mountIcons } from '../ui/icons.js';
import { mediaUrl } from '../utils/media.js';
import { pickIconSet } from '../utils/icon-resolver.js';

const VIEW_OPTIONS = [
  ['list', 'List view', 'Rows with name, date and size columns.'],
  ['icons', 'Icon view', 'A grid of large file and folder icons.'],
  ['thumbnails', 'Thumbnail view', 'Image and video thumbnails with adjustable size.'],
  ['gallery', 'Gallery view', 'A large preview with a filmstrip of items below.'],
  ['columns', 'Column view', 'Browse nested folders side by side.'],
];

const TOOLBAR_OPTIONS = [
  ['hidden', 'Show hidden files', 'Toggle files and folders whose names start with a dot.'],
  ['newFolder', 'New folder', 'Create a folder in the current location.'],
  ['refresh', 'Refresh', 'Reload the current folder.'],
  ['copy', 'Copy', 'Copy the selected files or folders.'],
  ['cut', 'Cut', 'Cut the selected files or folders to move them.'],
  ['trash', 'Move to Trash', 'Move the selected files or folders to the Trash.'],
  ['reveal', 'Reveal in Finder', 'Show the selection (or current folder) in Finder.'],
  ['info', 'Info', 'Toggle a side panel with details about the selected item.'],
];

// Keys shown in each set's preview strip, in order of preference.
const PREVIEW_KEYS = ['folder', 'file', 'png', 'jpg', 'mp4', 'mp3', 'pdf', 'zip', 'js', 'json', 'txt'];

const $ = (id) => document.getElementById(id);

let settings = null;
let iconSets = { sets: [], errors: [] };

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

const render = () => {
  renderTheme();
  renderIconSets();
  renderViews();
  renderToolbar();
  $('tabs-toggle').checked = settings.tabs;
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
  $('tabs-toggle').addEventListener('change', (e) => update({ tabs: e.target.checked }));
  $('btn-open-icon-folder').addEventListener('click', () => api.openIconSetsFolder());
  $('btn-reload-icons').addEventListener('click', async () => {
    iconSets = await api.reloadIconSets();
    render();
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
};

const init = async () => {
  mountIcons();
  [settings, iconSets] = await Promise.all([api.getSettings(), api.listIconSets()]);
  bind();
  render();
};

init();
