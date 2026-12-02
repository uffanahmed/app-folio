import { state, sortOptions } from './state.js';
import { sortEntries } from './utils/sort.js';
import { updateSelectionClasses } from './views/file-list.js';
import { updateStatusBar } from './ui/status.js';

const refreshSelection = () => {
  updateSelectionClasses();
  updateStatusBar();
};

const sortedPaths = () => sortEntries(state.entries, sortOptions()).map((e) => e.path);

const rangeBetween = (fromPath, toPath) => {
  const order = sortedPaths();
  const a = order.indexOf(fromPath);
  const b = order.indexOf(toPath);
  if (a < 0 || b < 0) return [toPath];
  return order.slice(Math.min(a, b), Math.max(a, b) + 1);
};

export const selectOnly = (entryPath) => {
  state.selected = new Set([entryPath]);
  state.anchor = entryPath;
  refreshSelection();
};

export const clearSelection = () => {
  state.selected = new Set();
  state.anchor = null;
  refreshSelection();
};

export const selectAll = () => {
  state.selected = new Set(state.entries.map((e) => e.path));
  refreshSelection();
};

// Click = single, Cmd/Ctrl = toggle, Shift = range from the last clicked item.
export const onItemClick = (event, entryPath) => {
  if (event.shiftKey && state.anchor) {
    state.selected = new Set(rangeBetween(state.anchor, entryPath));
  } else if (event.metaKey || event.ctrlKey) {
    const next = new Set(state.selected);
    if (next.has(entryPath)) next.delete(entryPath);
    else next.add(entryPath);
    state.selected = next;
    state.anchor = entryPath;
  } else {
    state.selected = new Set([entryPath]);
    state.anchor = entryPath;
  }
  refreshSelection();
};
