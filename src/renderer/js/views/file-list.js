import { el } from '../dom.js';
import { state, sortOptions } from '../state.js';
import { formatDate, formatSize } from '../utils/format.js';
import { sortEntries } from '../utils/sort.js';
import { updateStatusBar } from '../ui/status.js';
import { applyPreview } from './previews.js';

const createItem = (entry) => {
  const li = document.createElement('li');
  li.dataset.path = entry.path;

  const glyph = document.createElement('span');
  glyph.className = 'glyph';
  glyph.textContent = entry.isDirectory ? '📁' : '📄';

  const img = document.createElement('img');
  img.className = 'preview';
  img.alt = '';
  img.draggable = false;
  img.loading = 'lazy';
  img.hidden = true;
  img.onerror = () => applyPreview(li);

  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = entry.name;

  if (state.viewMode === 'list') {
    const nameCell = document.createElement('span');
    nameCell.className = 'name-cell';
    nameCell.append(glyph, img, name);

    const modified = document.createElement('span');
    modified.className = 'meta';
    modified.textContent = formatDate(entry.modifiedMs);

    const size = document.createElement('span');
    size.className = 'meta';
    size.textContent = entry.isDirectory ? '--' : formatSize(entry.size);

    li.append(nameCell, modified, size);
  } else {
    const frame = document.createElement('div');
    frame.className = 'tile-frame';
    frame.append(glyph, img);
    li.append(frame, name);
  }
  return li;
};

export const updateSelectionClasses = () => {
  el.list.querySelectorAll('li[data-path]').forEach((li) => {
    li.classList.toggle('selected', state.selected.has(li.dataset.path));
  });
};

export const renderList = () => {
  el.list.className = `file-list view-${state.viewMode}`;
  el.list.replaceChildren(...sortEntries(state.entries, sortOptions()).map(createItem));
  el.empty.hidden = state.entries.length > 0;
  updateSelectionClasses();
  updateStatusBar();
  el.list.querySelectorAll('li[data-path]').forEach(applyPreview);
};
