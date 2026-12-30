import { api } from '../api.js';
import { state } from '../state.js';
import { el } from '../dom.js';
import { on } from '../events/bus.js';
import { load, navigate } from '../navigation.js';
import { renderList } from '../views/file-list.js';
import { renderToolbar } from './toolbar.js';
import { leaveSearchResults } from '../utils/search-state.js';
import { EXTENSION_GROUPS } from '../utils/extension-groups.js';
import { canSaveSearch, hasSearchCriteria, SEARCH_FLAGS } from '../utils/smart-folders.js';
import { initSmartFolders } from './smart-folders.js';

const RENDER_THROTTLE_MS = 150;
const TYPING_DELAY_MS = 300;

const $ = (id) => document.getElementById(id);
const ui = {};
const selectedExtensions = new Set();
let nextSearchId = 1;
let renderTimer = null;
let typingTimer = null;
let typePopup = null;

const folderName = (dirPath) => dirPath.split('/').filter(Boolean).pop() || '/';

const readOptions = () => ({
  query: ui.query.value,
  mode: ui.mode.value,
  files: ui.files.checked,
  folders: ui.folders.checked,
  hiddenFiles: ui.hiddenFiles.checked,
  hiddenFolders: ui.hiddenFolders.checked,
  caseSensitive: ui.caseSensitive.checked,
  deep: ui.deep.checked,
  extensions: [...selectedExtensions],
});

const hasCriteria = () => hasSearchCriteria(readOptions());
const syncSave = () => { ui.save.disabled = !state.path || !canSaveSearch(readOptions()); };

const showSummary = (text, isError = false) => {
  ui.summary.textContent = text;
  ui.summary.hidden = !text;
  ui.summary.classList.toggle('error', isError);
};

const setProgress = (progress) => {
  if (!progress) {
    ui.progress.hidden = true;
    return;
  }
  ui.progress.hidden = false;
  const { scannedFolders, pendingFolders, found, currentFolder } = progress;
  // The total isn't known up front, so progress is folders scanned versus folders discovered.
  const ratio = scannedFolders / Math.max(scannedFolders + pendingFolders, 1);
  ui.progressBar.style.width = `${Math.max(4, Math.round(ratio * 100))}%`;
  ui.progressText.textContent = `${found} found · ${scannedFolders} folders scanned · ${currentFolder}`;
  ui.progressText.title = currentFolder;
};

const renderResults = () => {
  clearTimeout(renderTimer);
  renderTimer = null;
  renderToolbar();
  renderList();
};

const scheduleRender = () => {
  if (renderTimer === null) renderTimer = setTimeout(renderResults, RENDER_THROTTLE_MS);
};

const addResults = (results) => {
  results.forEach((entry) => {
    if (state.byPath.has(entry.path)) return;
    state.entries.push(entry);
    state.byPath.set(entry.path, entry);
  });
};

const summaryText = (summary, options) => {
  const count = state.entries.length;
  const where = options.deep ? 'all subfolders' : 'this folder and the folders directly inside it';
  const base = `${count} result${count === 1 ? '' : 's'} in “${folderName(state.search?.root ?? state.path)}” (${where}).`;
  if (summary.truncated) return `${base} Stopped at ${count} results; refine the search to narrow it down.`;
  if (summary.cancelled) return `${base} Search stopped after ${summary.scannedFolders} folders.`;
  return base;
};

// Shows the folder listing again after search results.
const exitResults = async () => {
  clearTimeout(renderTimer);
  renderTimer = null;
  if (leaveSearchResults()) await load(state.path);
};

const runSearch = async (smartFolderId = null) => {
  clearTimeout(typingTimer);
  syncSave();
  if (!hasCriteria()) {
    showSummary('');
    await exitResults();
    return;
  }
  const options = readOptions();
  if (!options.files && !options.folders) {
    showSummary('Choose File names, Folder names, or both.', true);
    return;
  }

  const previous = state.search;
  if (previous?.running) api.cancelSearch(previous.id);
  const id = nextSearchId++;
  state.search = {
    id,
    smartFolderId,
    root: previous?.root ?? state.path,
    running: true,
    savedView: previous?.savedView ?? { mode: state.viewMode, thumbSize: state.thumbSize },
  };
  state.viewMode = 'list';
  state.entries = [];
  state.byPath = new Map();
  state.selected = new Set();
  state.anchor = null;
  state.cursor = null;
  showSummary('');
  setProgress({ scannedFolders: 0, pendingFolders: 1, found: 0, currentFolder: state.search.root });
  renderResults();

  try {
    const summary = await api.startSearch(id, state.search.root, options);
    if (state.search?.id !== id) return;
    state.search.running = false;
    setProgress(null);
    renderResults();
    showSummary(summaryText(summary, options));
  } catch (err) {
    if (state.search?.id !== id) return;
    state.search.running = false;
    setProgress(null);
    renderResults();
    const message = String(err?.message ?? err).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');
    showSummary(`Search failed: ${message}`, true);
  }
};

const stopSearch = () => {
  if (state.search?.running) api.cancelSearch(state.search.id);
};

const onBatch = ({ searchId, results, progress }) => {
  if (state.search?.id !== searchId || !state.search.running) return;
  addResults(results);
  setProgress(progress);
  scheduleRender();
};

/* File type picker */

const typesLabel = () => {
  if (selectedExtensions.size === 0) return 'All types';
  const full = EXTENSION_GROUPS.filter((g) => g.extensions.every((ext) => selectedExtensions.has(ext)));
  const covered = new Set(full.flatMap((g) => g.extensions));
  const loose = [...selectedExtensions].filter((ext) => !covered.has(ext)).map((ext) => `.${ext}`);
  const parts = [...full.map((g) => g.label), ...loose];
  return parts.length <= 2 ? parts.join(', ') : `${parts.length} types`;
};

const closeTypePicker = () => {
  typePopup?.remove();
  typePopup = null;
  ui.types.classList.remove('open');
};

const syncTypePicker = () => {
  ui.types.textContent = typesLabel();
  ui.types.classList.toggle('filtered', selectedExtensions.size > 0);
  typePopup?.querySelectorAll('[data-group]').forEach((box) => {
    const group = EXTENSION_GROUPS.find((g) => g.id === box.dataset.group);
    const picked = group.extensions.filter((ext) => selectedExtensions.has(ext)).length;
    box.checked = picked === group.extensions.length;
    box.indeterminate = picked > 0 && picked < group.extensions.length;
  });
  typePopup?.querySelectorAll('[data-ext]').forEach((box) => {
    box.checked = selectedExtensions.has(box.dataset.ext);
  });
};

const onTypesChanged = () => {
  syncTypePicker();
  syncSave();
  if (hasCriteria() || state.search) runSearch();
};

const checkbox = (dataset, text, className) => {
  const label = document.createElement('label');
  label.className = className;
  const input = document.createElement('input');
  input.type = 'checkbox';
  Object.assign(input.dataset, dataset);
  const span = document.createElement('span');
  span.textContent = text;
  label.append(input, span);
  return label;
};

const buildTypePicker = () => {
  const popup = document.createElement('div');
  popup.className = 'type-picker';
  popup.addEventListener('click', (e) => e.stopPropagation());

  const head = document.createElement('div');
  head.className = 'type-picker-head';
  const title = document.createElement('span');
  title.textContent = 'File types';
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'type-picker-clear';
  clear.textContent = 'Any type';
  clear.addEventListener('click', () => {
    selectedExtensions.clear();
    onTypesChanged();
  });
  head.append(title, clear);

  const body = document.createElement('div');
  body.className = 'type-picker-body';
  EXTENSION_GROUPS.forEach((group) => {
    const section = document.createElement('section');
    section.className = 'type-group';
    const header = checkbox({ group: group.id }, `${group.label} (${group.extensions.length})`, 'type-group-title');
    const chips = document.createElement('div');
    chips.className = 'type-chips';
    chips.append(...group.extensions.map((ext) => checkbox({ ext }, `.${ext}`, 'type-chip')));
    section.append(header, chips);
    body.append(section);
  });

  popup.addEventListener('change', (e) => {
    const { group, ext } = e.target.dataset;
    if (group) {
      const { extensions } = EXTENSION_GROUPS.find((g) => g.id === group);
      extensions.forEach((item) => (e.target.checked ? selectedExtensions.add(item) : selectedExtensions.delete(item)));
    } else if (ext) {
      if (e.target.checked) selectedExtensions.add(ext);
      else selectedExtensions.delete(ext);
    }
    onTypesChanged();
  });

  popup.append(head, body);
  return popup;
};

const openTypePicker = () => {
  closeTypePicker();
  typePopup = buildTypePicker();
  document.body.append(typePopup);
  ui.types.classList.add('open');
  const rect = ui.types.getBoundingClientRect();
  const { width } = typePopup.getBoundingClientRect();
  typePopup.style.left = `${Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)}px`;
  typePopup.style.top = `${rect.bottom + 4}px`;
  typePopup.style.maxHeight = `${Math.max(200, window.innerHeight - rect.bottom - 16)}px`;
  syncTypePicker();
};

/* Panel */

const isOpen = () => !ui.panel.hidden;

export const openSearch = () => {
  ui.panel.hidden = false;
  el.searchButton?.classList.add('active');
  ui.query.placeholder = `Search in “${folderName(state.search?.root ?? state.path)}”`;
  syncSave();
  ui.query.focus();
  ui.query.select();
};

export const closeSearch = async () => {
  clearTimeout(typingTimer);
  closeTypePicker();
  ui.panel.hidden = true;
  el.searchButton?.classList.remove('active');
  showSummary('');
  setProgress(null);
  await exitResults();
};

// Hides the form without reloading the folder (the caller shows something else).
export const closeSearchPanel = async () => {
  if (!isOpen()) return;
  clearTimeout(typingTimer);
  closeTypePicker();
  ui.panel.hidden = true;
  el.searchButton?.classList.remove('active');
  showSummary('');
  setProgress(null);
};

export const toggleSearch = () => (isOpen() ? closeSearch() : openSearch());

const openSmartFolder = async ({ id, root, options }) => {
  clearTimeout(typingTimer);
  closeTypePicker();
  if (!(await navigate(root, { record: root !== state.path }))) return;
  ui.query.value = options.query;
  ui.mode.value = options.mode;
  SEARCH_FLAGS.forEach((flag) => { ui[flag].checked = options[flag]; });
  selectedExtensions.clear();
  options.extensions.forEach((ext) => selectedExtensions.add(ext));
  syncTypePicker();
  openSearch();
  await runSearch(id);
};

export const initSearch = () => {
  Object.assign(ui, {
    panel: $('search-panel'),
    query: $('search-query'),
    mode: $('search-mode'),
    types: $('search-types'),
    files: $('search-files'),
    folders: $('search-folders'),
    hiddenFiles: $('search-hidden-files'),
    hiddenFolders: $('search-hidden-folders'),
    caseSensitive: $('search-case'),
    deep: $('search-deep'),
    progress: $('search-progress'),
    progressBar: $('search-progress-bar'),
    progressText: $('search-progress-text'),
    summary: $('search-summary'),
    save: $('search-save'),
  });

  initSmartFolders({
    open: openSmartFolder,
    getActiveId: () => state.search?.smartFolderId,
    getDefinition: () => {
      const options = readOptions();
      const root = state.search?.root ?? state.path;
      return root && canSaveSearch(options) ? { root, options } : null;
    },
  });
  el.searchButton?.addEventListener('click', toggleSearch);
  api.onMenu('menu:search', openSearch);
  api.onSearchBatch(onBatch);

  ui.panel.addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch();
  });
  ui.query.addEventListener('input', () => {
    syncSave();
    clearTimeout(typingTimer);
    typingTimer = setTimeout(runSearch, TYPING_DELAY_MS);
  });
  // Changing an option re-runs the current search straight away.
  [ui.mode, ui.files, ui.folders, ui.hiddenFiles, ui.hiddenFolders, ui.caseSensitive, ui.deep].forEach((input) =>
    input.addEventListener('change', () => {
      syncSave();
      if (hasCriteria()) runSearch();
    }),
  );
  ui.types.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typePopup) closeTypePicker();
    else openTypePicker();
  });
  $('search-close').addEventListener('click', closeSearch);
  $('search-stop').addEventListener('click', stopSearch);

  ui.panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (typePopup) closeTypePicker();
    else if (state.search?.running) stopSearch();
    else closeSearch();
  });
  document.addEventListener('click', (e) => {
    if (typePopup && !typePopup.contains(e.target)) closeTypePicker();
  });
  window.addEventListener('resize', closeTypePicker);

  // Navigating away (opening a result folder, Back, a tab switch) ends the results but keeps the form.
  on('search-ended', () => {
    clearTimeout(typingTimer);
    clearTimeout(renderTimer);
    renderTimer = null;
    setProgress(null);
    showSummary('');
    if (isOpen()) ui.query.placeholder = `Search in “${folderName(state.path)}”`;
  });
  on('list-rendered', () => {
    syncSave();
    if (isOpen() && !state.search) ui.query.placeholder = `Search in “${folderName(state.path)}”`;
  });
};
