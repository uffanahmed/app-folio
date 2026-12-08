import { state, sortOptions } from './state.js';
import { arrangeEntries, flattenGroups } from './utils/sort.js';
import { el } from './dom.js';
import { updateSelectionClasses } from './views/file-list.js';
import { updateStatusBar } from './ui/status.js';
import { emit } from './events/bus.js';

const refreshSelection = () => {
  updateSelectionClasses();
  updateStatusBar();
  emit('selection-changed');
};

const sortedPaths = () => flattenGroups(arrangeEntries(state.entries, sortOptions())).map((e) => e.path);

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
  state.cursor = entryPath;
  refreshSelection();
};

export const clearSelection = () => {
  state.selected = new Set();
  state.anchor = null;
  state.cursor = null;
  refreshSelection();
};

export const selectAll = () => {
  state.selected = new Set(state.entries.map((e) => e.path));
  refreshSelection();
};

// Replaces the selection without moving the anchor. Used by drag-box selection.
export const setSelection = (paths) => {
  state.selected = new Set(paths);
  refreshSelection();
};

// Checkbox click: adds or removes one item and leaves the rest of the selection alone.
export const toggleSelection = (entryPath) => {
  const next = new Set(state.selected);
  if (next.has(entryPath)) next.delete(entryPath);
  else next.add(entryPath);
  state.selected = next;
  state.anchor = entryPath;
  state.cursor = entryPath;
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
  state.cursor = entryPath;
  refreshSelection();
};

// Number of tiles per row in icon/thumbnail views, read from the rendered layout.
const columnCount = () => {
  const items = [...el.list.querySelectorAll('li[data-path]')];
  const firstTop = items[0]?.offsetTop;
  const breakAt = items.findIndex((li) => li.offsetTop !== firstTop);
  return breakAt === -1 ? Math.max(items.length, 1) : breakAt;
};

const STEP_KEYS = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Home: 'home',
  End: 'end',
};

// Arrow/Home/End keys move the cursor. Shift extends the selection from the anchor.
export const moveSelection = (key, { extend = false } = {}) => {
  const step = STEP_KEYS[key];
  const order = sortedPaths();
  if (!step || order.length === 0) return;

  // List and column views are single-column; the gallery strip is a single row.
  const cols = ['icons', 'thumbnails'].includes(state.viewMode) ? columnCount() : 1;
  const current = order.indexOf(state.cursor);
  const last = order.length - 1;
  const offsets = { left: -1, right: 1, up: -cols, down: cols };

  let index;
  if (step === 'home') index = 0;
  else if (step === 'end') index = last;
  else if (current < 0) index = 0;
  else index = Math.min(Math.max(current + offsets[step], 0), last);

  const target = order[index];
  if (extend && state.anchor) {
    state.selected = new Set(rangeBetween(state.anchor, target));
  } else {
    state.selected = new Set([target]);
    state.anchor = target;
  }
  state.cursor = target;
  refreshSelection();
  el.list.querySelector(`li[data-path="${CSS.escape(target)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
};
