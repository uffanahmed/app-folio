import { el } from '../dom.js';
import { state } from '../state.js';
import { parentOf } from '../utils/format.js';
import { updateSidebarActive } from './sidebar.js';
import { renderBreadcrumb } from './breadcrumb.js';

export const renderToolbar = () => {
  el.folderTitle.textContent = state.path.split('/').pop() || '/';
  if (!el.pathbar.classList.contains('editing')) renderBreadcrumb();
  el.back.disabled = state.historyIndex <= 0;
  el.forward.disabled = state.historyIndex >= state.history.length - 1;
  el.up.disabled = parentOf(state.path) === state.path;
  el.hidden.classList.toggle('active', state.showHidden);
  el.viewButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === state.viewMode));
  el.thumbSize.hidden = state.viewMode !== 'thumbnails';
  el.thumbSize.value = String(state.thumbSize);
  document.documentElement.style.setProperty('--thumb', `${state.thumbSize}px`);
  el.listHeader.hidden = state.viewMode !== 'list';
  el.sortButtons.forEach((btn) => {
    const isActive = btn.dataset.sort === state.sortKey;
    btn.classList.toggle('sorted', isActive);
    btn.classList.toggle('desc', isActive && state.sortDesc);
  });
  updateSidebarActive();
};
