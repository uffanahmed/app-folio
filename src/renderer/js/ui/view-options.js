import { state } from '../state.js';
import { VIEW_MODES, THUMB_SIZES, STORAGE_KEYS } from '../config.js';
import { renderList } from '../views/file-list.js';
import { renderToolbar } from './toolbar.js';
import { isViewEnabled } from '../settings.js';
import { clearMediaRestore } from '../utils/media-folder.js';
import { rememberFolderSort } from '../utils/folder-sort.js';

const refresh = () => {
  renderToolbar();
  renderList();
};

export const setViewMode = (mode) => {
  if (!VIEW_MODES.includes(mode) || !isViewEnabled(mode)) return;
  // Search results come from many folders, which column view can't show.
  if (state.search && mode === 'columns') return;
  clearMediaRestore();
  state.viewMode = mode;
  localStorage.setItem(STORAGE_KEYS.viewMode, mode);
  refresh();
};

export const setThumbSize = (size) => {
  if (!THUMB_SIZES.includes(size)) return;
  clearMediaRestore();
  state.thumbSize = size;
  localStorage.setItem(STORAGE_KEYS.thumbSize, String(size));
  refresh();
};

export const setZoomStep = ({ mode, size }) => {
  if (!VIEW_MODES.includes(mode) || !isViewEnabled(mode)) return;
  if (state.search && mode === 'columns') return;
  if (mode === 'thumbnails' && !THUMB_SIZES.includes(size)) return;
  clearMediaRestore();

  state.viewMode = mode;
  if (mode === 'thumbnails') {
    state.thumbSize = size;
    localStorage.setItem(STORAGE_KEYS.thumbSize, String(size));
  }
  localStorage.setItem(STORAGE_KEYS.viewMode, mode);
  refresh();
};

export const sortBy = (key) => {
  if (state.sortKey === key) {
    state.sortDesc = !state.sortDesc;
  } else {
    state.sortKey = key;
    state.sortDesc = false;
  }
  refresh();
};

// Applies any subset of sort/group settings, then re-renders the toolbar and list.
export const setSortAndGroup = (changes) => {
  Object.assign(state, changes);
  rememberFolderSort();
  refresh();
};
