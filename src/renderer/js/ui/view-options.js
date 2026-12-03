import { state } from '../state.js';
import { VIEW_MODES, THUMB_SIZES, STORAGE_KEYS } from '../config.js';
import { renderList } from '../views/file-list.js';
import { renderToolbar } from './toolbar.js';
import { isViewEnabled } from '../settings.js';

const refresh = () => {
  renderToolbar();
  renderList();
};

export const setViewMode = (mode) => {
  if (!VIEW_MODES.includes(mode) || !isViewEnabled(mode)) return;
  state.viewMode = mode;
  localStorage.setItem(STORAGE_KEYS.viewMode, mode);
  refresh();
};

export const setThumbSize = (size) => {
  if (!THUMB_SIZES.includes(size)) return;
  state.thumbSize = size;
  localStorage.setItem(STORAGE_KEYS.thumbSize, String(size));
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
