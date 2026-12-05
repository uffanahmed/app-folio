import { el } from '../dom.js';
import { api } from '../api.js';
import { state, sortOptions } from '../state.js';
import { formatDate, formatSize, isInside, ancestorDirs } from '../utils/format.js';
import { sortEntries } from '../utils/sort.js';
import { emit, on } from '../events/bus.js';
import { createItem } from './file-list.js';
import { createLargePreview, kindLabel } from './large-preview.js';

let renderToken = 0;

const createColumn = (dir, entries, openChild) => {
  const ul = document.createElement('ul');
  ul.className = 'file-list view-columns ancestor-column';
  ul.dataset.dir = dir;
  const sorted = sortEntries(entries, sortOptions());
  ul.replaceChildren(
    ...sorted.map((entry) => {
      const li = createItem(entry, 'columns');
      li.classList.toggle('open', entry.path === openChild);
      return li;
    }),
  );
  return ul;
};

const renderAncestors = async () => {
  const token = ++renderToken;
  // The root follows the user: it only resets when they leave the current column tree.
  if (!state.columnRoot || !isInside(state.path, state.columnRoot)) state.columnRoot = state.path;

  const dirs = ancestorDirs(state.path, state.columnRoot);
  const results = await Promise.all(
    dirs.map((dir) => api.list(dir, { showHidden: state.showHidden }).catch(() => ({ path: dir, entries: [] }))),
  );
  if (token !== renderToken || state.viewMode !== 'columns') return;

  const childOnPath = (index) => (index + 1 < dirs.length ? dirs[index + 1] : state.path);
  el.ancestorColumns.replaceChildren(...results.map((r, i) => createColumn(dirs[i], r.entries, childOnPath(i))));
  el.ancestorColumns.hidden = dirs.length === 0;
  el.ancestorColumns.querySelectorAll('li.open').forEach((li) => li.scrollIntoView({ block: 'nearest' }));
  el.browser.scrollLeft = el.browser.scrollWidth;
  emit('columns-layout-ready');
};

const detail = (label, value) => {
  const row = document.createElement('div');
  row.className = 'preview-detail';
  const key = document.createElement('span');
  key.textContent = label;
  const val = document.createElement('span');
  val.textContent = value;
  row.append(key, val);
  return row;
};

let previewPath = null;

const renderPreview = () => {
  const entry = state.selected.size === 1 ? state.byPath.get([...state.selected][0]) : null;
  const show = state.viewMode === 'columns' && entry && !entry.isDirectory;
  el.columnPreview.hidden = !show;
  if (!show) {
    previewPath = null;
    el.columnPreview.replaceChildren();
    return;
  }
  if (entry.path === previewPath) return;
  previewPath = entry.path;

  const name = document.createElement('div');
  name.className = 'preview-name';
  name.textContent = entry.name;
  el.columnPreview.replaceChildren(
    createLargePreview(entry, { playable: true }),
    name,
    detail('Kind', kindLabel(entry)),
    detail('Size', formatSize(entry.size)),
    detail('Modified', formatDate(entry.modifiedMs)),
  );
  el.browser.scrollLeft = el.browser.scrollWidth;
};

const reset = () => {
  renderToken += 1;
  el.ancestorColumns.hidden = true;
  el.ancestorColumns.replaceChildren();
  el.columnPreview.hidden = true;
  el.columnPreview.replaceChildren();
  previewPath = null;
  emit('columns-layout-ready');
};

export const initColumns = ({ navigate, selectOnly }) => {
  on('list-rendered', () => {
    previewPath = null;
    if (state.viewMode === 'columns') renderAncestors();
    else reset();
  });
  on('selection-changed', renderPreview);

  // Clicking in a parent column jumps back to that level, like Finder.
  el.ancestorColumns.addEventListener('click', async (e) => {
    const li = e.target.closest('li[data-path]');
    const column = e.target.closest('.ancestor-column');
    if (!column) return;
    if (li?.querySelector('.column-chevron')) {
      await navigate(li.dataset.path);
      return;
    }
    await navigate(column.dataset.dir);
    if (li) selectOnly(li.dataset.path);
  });
};
