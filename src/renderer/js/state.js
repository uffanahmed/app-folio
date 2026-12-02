import { VIEW_MODES, THUMB_SIZES, DEFAULT_VIEW_MODE, DEFAULT_THUMB_SIZE, STORAGE_KEYS } from './config.js';

const storedView = localStorage.getItem(STORAGE_KEYS.viewMode);
const storedSize = Number(localStorage.getItem(STORAGE_KEYS.thumbSize));

// Single source of truth for UI state. Modules read it directly and update it before re-rendering.
export const state = {
  home: '',
  path: '',
  history: [],
  historyIndex: -1,
  entries: [],
  byPath: new Map(),
  selected: new Set(),
  anchor: null,
  cursor: null,
  sortKey: 'name',
  sortDesc: false,
  showHidden: false,
  viewMode: VIEW_MODES.includes(storedView) ? storedView : DEFAULT_VIEW_MODE,
  thumbSize: THUMB_SIZES.includes(storedSize) ? storedSize : DEFAULT_THUMB_SIZE,
};

export const sortOptions = () => ({ key: state.sortKey, desc: state.sortDesc });
