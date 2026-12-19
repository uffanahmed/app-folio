import { el } from '../dom.js';
import { state, sortOptions } from '../state.js';
import { visibleListColumns } from './list-columns.js';
import { isInside } from '../utils/format.js';
import { virtualTitle } from '../utils/virtual-views.js';
import { arrangeEntries, flattenGroups } from '../utils/sort.js';
import { updateStatusBar } from '../ui/status.js';
import { svg } from '../ui/icons.js';
import { emit } from '../events/bus.js';
import { createGlyph, createPreview } from './previews.js';
import { applyFolderMosaic } from './folder-mosaic.js';
import { VIEW_MODES } from '../config.js';

const createName = (entry) => {
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = entry.name;
  return name;
};

const withPreview = (li, entry, glyph, options) => {
  const preview = createPreview(li, entry, options);
  return preview ? [glyph, preview] : [glyph];
};

// Quick video preview only applies to the icon and thumbnail views (gallery keeps static previews).
const QUICK_PREVIEW_MODES = ['icons', 'thumbnails'];

// Views that show a selection checkbox when the setting is on. Columns and gallery keep Cmd/Ctrl-click.
const CHECKBOX_MODES = ['list', 'icons', 'thumbnails'];

const addCheckbox = (li, mode) => {
  const box = document.createElement('span');
  box.className = 'select-check';
  box.setAttribute('role', 'checkbox');
  box.setAttribute('aria-checked', 'false');
  // List rows keep the checkbox in the name cell so the column grid stays aligned.
  if (mode === 'list') li.querySelector('.name-cell').prepend(box);
  else {
    li.classList.add('has-checkbox');
    li.prepend(box);
  }
};

const LAYOUTS = {
  list: (li, entry) => {
    const nameCell = document.createElement('span');
    nameCell.className = 'name-cell';
    nameCell.append(...withPreview(li, entry, createGlyph(entry)), createName(entry));

    const cells = visibleListColumns().filter((column) => column.value).map((column) => {
      const cell = document.createElement('span');
      cell.className = `meta col-${column.id}`;
      cell.textContent = column.value(entry);
      cell.title = cell.textContent;
      return cell;
    });

    li.append(nameCell, ...cells);
  },

  // Column rows: icon, name, and a chevron for folders (like Finder).
  columns: (li, entry) => {
    li.append(createGlyph(entry), createName(entry));
    if (entry.isDirectory) {
      const chevron = document.createElement('span');
      chevron.className = 'column-chevron';
      chevron.innerHTML = svg('chevron');
      li.append(chevron);
    }
  },

  tile: (li, entry, mode) => {
    const frame = document.createElement('div');
    frame.className = 'tile-frame';
    const interactive = QUICK_PREVIEW_MODES.includes(mode);
    frame.append(...withPreview(li, entry, createGlyph(entry), { interactive }));
    li.append(frame, createName(entry));
  },
};

export const createItem = (entry, mode = state.viewMode) => {
  const li = document.createElement('li');
  li.dataset.path = entry.path;
  li.title = entry.name;
  li.draggable = true;
  (LAYOUTS[mode] ?? LAYOUTS.tile)(li, entry, mode);
  if (state.settings?.selectionCheckbox && CHECKBOX_MODES.includes(mode)) addCheckbox(li, mode);
  if (entry.isDirectory && state.settings?.folderMosaic) applyFolderMosaic(li, entry);
  if (entry.name.startsWith('.')) applyHiddenStyle(li, state.settings?.hiddenStyle);
  return li;
};

// Dotfiles are only listed when "Show hidden files" is on, so this only changes how they look.
const applyHiddenStyle = (li, style = 'transparent') => {
  li.classList.add('hidden-entry', `hidden-${style}`);
  if (style !== 'eye') return;
  const badge = document.createElement('span');
  badge.className = 'hidden-badge';
  badge.innerHTML = svg('eye');
  li.append(badge);
};

const createGroupHeading = (label) => {
  const li = document.createElement('li');
  li.className = 'group-heading';
  li.textContent = label;
  return li;
};

// Rows for a column or grid: each group's heading followed by its items.
export const buildRows = (groups, mode, decorate) => {
  const rows = [];
  groups.forEach((group) => {
    if (group.label) rows.push(createGroupHeading(group.label));
    group.entries.forEach((entry) => {
      const li = createItem(entry, mode);
      decorate?.(li, entry);
      rows.push(li);
    });
  });
  return rows;
};

// Search results come from many folders, so each row also says where it lives.
const addSearchLocation = (li, entry) => {
  const root = state.search.root;
  const parent = entry.path.slice(0, entry.path.lastIndexOf('/')) || '/';
  if (state.search.virtual) {
    const shown = state.home && isInside(parent, state.home) ? `~${parent.slice(state.home.length)}` : parent;
    const location = document.createElement('span');
    location.className = 'search-location';
    location.textContent = `in ${shown}`;
    location.title = parent;
    (li.querySelector('.name-cell') ?? li).append(location);
    return;
  }
  const relative = parent === root ? '' : parent.slice(root === '/' ? 1 : root.length + 1);
  const location = document.createElement('span');
  location.className = 'search-location';
  location.textContent = relative ? `in ${relative}` : 'in this folder';
  location.title = parent;
  (li.querySelector('.name-cell') ?? li).append(location);
};

const emptyMessage = () => {
  if (!state.search) return 'This folder is empty.';
  const title = virtualTitle(state.search.virtual);
  if (state.search.virtual === 'recents') return state.search.running ? 'Loading Recents…' : 'No recent files.';
  if (title) return state.search.running ? `Loading “${title}”…` : `No items tagged “${title}”.`;
  return state.search.running ? 'Searching…' : 'No matching items.';
};

export const updateSelectionClasses = () => {
  el.list.querySelectorAll('li[data-path]').forEach((li) => {
    const selected = state.selected.has(li.dataset.path);
    li.classList.toggle('selected', selected);
    li.querySelector('.select-check')?.setAttribute('aria-checked', String(selected));
  });
};

// Gallery always shows something on stage, so it starts with the first item selected (like Finder).
const ensureGallerySelection = (sorted) => {
  if (state.viewMode !== 'gallery' || state.selected.size > 0 || sorted.length === 0) return;
  const first = sorted[0].path;
  state.selected = new Set([first]);
  state.anchor = first;
  state.cursor = first;
};

export const renderList = () => {
  const groups = arrangeEntries(state.entries, sortOptions());
  const sorted = flattenGroups(groups);
  ensureGallerySelection(sorted);

  el.browser.classList.remove(...VIEW_MODES.map((mode) => `mode-${mode}`));
  el.browser.classList.add(`mode-${state.viewMode}`);
  el.list.className = `file-list view-${state.viewMode}`;
  el.list.className += state.search ? ' search-results' : '';
  el.list.replaceChildren(...buildRows(groups, state.viewMode, state.search ? addSearchLocation : undefined));
  // An empty column is self-explanatory, and the overlay would cover the parent columns.
  el.empty.textContent = emptyMessage();
  el.empty.hidden = state.entries.length > 0 || (state.viewMode === 'columns' && !state.search);
  updateSelectionClasses();
  updateStatusBar();
  emit('list-rendered');
  emit('selection-changed');
};
