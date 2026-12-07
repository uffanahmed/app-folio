import { state } from '../state.js';

const STORAGE_KEY = 'appfolio.folderSorts';
const FIELDS = ['sortKey', 'sortDesc', 'groupKey', 'groupDesc'];

const readAll = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    return {};
  }
};

const fromDefaults = () => {
  const d = state.settings?.defaultSort;
  return {
    sortKey: d?.key ?? 'name',
    sortDesc: d?.desc ?? false,
    groupKey: d?.groupKey ?? 'none',
    groupDesc: d?.groupDesc ?? false,
  };
};

// Picks the sort for a folder: the configured default, or what the user last chose there.
export const applyFolderSort = (dirPath) => {
  const saved = state.settings?.folderSortBehavior === 'last' ? readAll()[dirPath] : null;
  Object.assign(state, saved ?? fromDefaults());
};

export const rememberFolderSort = () => {
  if (state.settings?.folderSortBehavior !== 'last' || !state.path || state.search?.virtual) return;
  const all = readAll();
  all[state.path] = Object.fromEntries(FIELDS.map((field) => [field, state[field]]));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
};
