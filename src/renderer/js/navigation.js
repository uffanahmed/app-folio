import { api } from './api.js';
import { state } from './state.js';
import { parentOf, isInside } from './utils/format.js';
import { renderList } from './views/file-list.js';
import { renderToolbar } from './ui/toolbar.js';
import { showError } from './ui/status.js';
import { leaveSearchResults } from './utils/search-state.js';
import { applyMediaView } from './utils/media-folder.js';
import { applyFolderSort } from './utils/folder-sort.js';
import { applyDefaultView } from './utils/default-view.js';

let latestLoad = 0;

export const load = async (dirPath) => {
  const request = ++latestLoad;
  leaveSearchResults();
  try {
    const result = await api.list(dirPath, { showHidden: state.showHidden });
    if (request !== latestLoad) return false;
    const changedFolder = result.path !== state.path;
    state.path = result.path;
    // Opening a folder inside the column tree must stay in column view.
    const insideColumns = state.viewMode === 'columns' && state.columnRoot && isInside(result.path, state.columnRoot);
    if (changedFolder && !insideColumns) applyFolderSort(result.path);
    if (changedFolder && !insideColumns && state.settings?.folderViewBehavior === 'default') {
      state.mediaRestore = null;
      applyDefaultView();
    }
    state.entries = result.entries;
    if (changedFolder && !insideColumns) applyMediaView(result.entries);
    state.byPath = new Map(result.entries.map((e) => [e.path, e]));
    // Keep selection across refreshes, but drop items that no longer exist.
    state.selected = changedFolder
      ? new Set()
      : new Set([...state.selected].filter((p) => state.byPath.has(p)));
    if (changedFolder) state.anchor = null;
    showError('');
  } catch (err) {
    if (request !== latestLoad) return false;
    state.entries = [];
    state.byPath = new Map();
    state.selected = new Set();
    showError(`Cannot open "${dirPath}": ${err.message}`);
    renderToolbar();
    renderList();
    return false;
  }
  renderToolbar();
  renderList();
  return true;
};

// Navigating truncates forward history, like a browser.
export const navigate = (dirPath, { record = true } = {}) => {
  if (record) {
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(dirPath);
    state.historyIndex = state.history.length - 1;
  }
  return load(dirPath);
};

export const goBack = () => {
  if (state.historyIndex <= 0) return;
  state.historyIndex -= 1;
  load(state.history[state.historyIndex]);
};

export const goForward = () => {
  if (state.historyIndex >= state.history.length - 1) return;
  state.historyIndex += 1;
  load(state.history[state.historyIndex]);
};

export const goUp = () => {
  const parent = parentOf(state.path);
  if (parent !== state.path) navigate(parent);
};

export const refresh = () => load(state.path);

export const toggleHidden = () => {
  state.showHidden = !state.showHidden;
  load(state.path);
};
