import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { onItemClick, clearSelection, selectOnly, toggleSelection } from '../selection.js';
import { activate } from '../actions.js';
import { navigate } from '../navigation.js';
import { openTab, listTabs } from '../ui/tabs.js';
import { tabsEnabled } from '../settings.js';
import { consumeMarqueeClick } from './marquee.js';

const isPlainClick = (e) => !e.shiftKey && !e.metaKey && !e.ctrlKey;

export const initListEvents = () => {
  el.list.addEventListener('click', (e) => {
    // The click that ends a box selection must not clear or change the new selection.
    if (consumeMarqueeClick()) return;
    const li = e.target.closest('li[data-path]');
    if (!li) {
      clearSelection();
      return;
    }
    if (e.target.closest('.select-check')) {
      toggleSelection(li.dataset.path);
      return;
    }
    const entry = state.byPath.get(li.dataset.path);
    // Column view opens folders on a single click, adding a column to the right.
    if (state.viewMode === 'columns' && entry?.isDirectory && isPlainClick(e)) navigate(entry.path);
    else onItemClick(e, li.dataset.path);
  });

  el.list.addEventListener('dblclick', (e) => {
    if (e.target.closest('.select-check')) return;
    const li = e.target.closest('li[data-path]');
    if (li) activate(state.byPath.get(li.dataset.path));
  });

  // Middle-click a folder opens it in a new tab, like a browser link.
  el.list.addEventListener('auxclick', (e) => {
    if (e.button !== 1 || !tabsEnabled()) return;
    const entry = state.byPath.get(e.target.closest('li[data-path]')?.dataset.path);
    if (entry?.isDirectory) openTab(entry.path);
  });

  el.list.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const li = e.target.closest('li[data-path]');
    let pasteTarget = state.path;
    let openInTabPath = null;
    if (li) {
      const entryPath = li.dataset.path;
      if (!state.selected.has(entryPath)) selectOnly(entryPath);
      // Pasting onto a single right-clicked folder pastes inside it, like Finder.
      const entry = state.byPath.get(entryPath);
      if (state.selected.size === 1 && entry?.isDirectory) {
        pasteTarget = entry.path;
        openInTabPath = entry.path;
      }
    } else {
      clearSelection();
    }
    api.showContextMenu({
      paths: [...state.selected],
      currentDir: state.path,
      pasteTarget,
      openInTabPath,
      tabs: tabsEnabled() ? listTabs() : [],
    });
  });
};
