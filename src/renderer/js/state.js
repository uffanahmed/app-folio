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
  groupKey: 'none',
  groupDesc: false,
  showHidden: false,
  viewMode: VIEW_MODES.includes(storedView) ? storedView : DEFAULT_VIEW_MODE,
  thumbSize: THUMB_SIZES.includes(storedSize) ? storedSize : DEFAULT_THUMB_SIZE,
  // Column view shows every folder from columnRoot down to the current path.
  columnRoot: null,
  // View to return to after leaving a media folder.
  mediaRestore: null,
  // Set while search results replace the folder listing: { id, root, running, savedView }.
  search: null,
  infoOpen: localStorage.getItem(STORAGE_KEYS.infoOpen) === 'true',
  // Filled from the main process before the first render.
  settings: null,
  iconSets: [],
  colorSchemes: [],
  activeIconSet: null,
  defaultIconSet: null,
};

export const sortOptions = () => ({ key: state.sortKey, desc: state.sortDesc, groupKey: state.groupKey, groupDesc: state.groupDesc });
