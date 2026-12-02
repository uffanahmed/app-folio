import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { onItemClick, clearSelection, selectOnly } from '../selection.js';
import { activate } from '../actions.js';

export const initListEvents = () => {
  el.list.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-path]');
    if (li) onItemClick(e, li.dataset.path);
    else clearSelection();
  });

  el.list.addEventListener('dblclick', (e) => {
    const li = e.target.closest('li[data-path]');
    if (li) activate(state.byPath.get(li.dataset.path));
  });

  el.list.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const li = e.target.closest('li[data-path]');
    let pasteTarget = state.path;
    if (li) {
      const entryPath = li.dataset.path;
      if (!state.selected.has(entryPath)) selectOnly(entryPath);
      // Pasting onto a single right-clicked folder pastes inside it, like Finder.
      const entry = state.byPath.get(entryPath);
      if (state.selected.size === 1 && entry?.isDirectory) pasteTarget = entry.path;
    } else {
      clearSelection();
    }
    api.showContextMenu({ paths: [...state.selected], currentDir: state.path, pasteTarget });
  });
};
