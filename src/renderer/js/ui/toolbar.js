import { el } from '../dom.js';
import { state } from '../state.js';
import { parentOf } from '../utils/format.js';
import { virtualTitle } from '../utils/virtual-views.js';
import { isViewEnabled, isToolEnabled } from '../settings.js';
import { updateSidebarActive } from './sidebar.js';
import { renderBreadcrumb } from './breadcrumb.js';
import { renderTabs } from './tabs.js';
import { updateListHeader } from './list-header.js';

// Copy, cut and trash need a selection; reveal falls back to the current folder.
export const updateSelectionTools = () => {
  const hasSelection = state.selected.size > 0;
  el.copyButton.disabled = !hasSelection;
  el.cutButton.disabled = !hasSelection;
  el.duplicateButton.disabled = !hasSelection;
  el.trashButton.disabled = !hasSelection;
};

export const renderToolbar = () => {
  el.folderTitle.textContent = virtualTitle(state.search?.virtual) ?? (state.path.split('/').pop() || '/');
  if (!el.pathbar.classList.contains('editing')) renderBreadcrumb();
  el.back.disabled = state.historyIndex <= 0;
  el.forward.disabled = state.historyIndex >= state.history.length - 1;
  el.up.disabled = parentOf(state.path) === state.path;
  el.hidden.classList.toggle('active', state.showHidden);
  el.infoButton.classList.toggle('active', state.infoOpen);
  el.viewButtons.forEach((btn) => {
    btn.hidden = !isViewEnabled(btn.dataset.view);
    btn.classList.toggle('active', btn.dataset.view === state.viewMode);
  });
  el.toolButtons.forEach((btn) => {
    btn.hidden = !isToolEnabled(btn.dataset.tool);
  });
  document.querySelectorAll('.toolbar-group').forEach((group) => {
    group.hidden = [...group.children].every((child) => child.hidden);
  });
  el.thumbSize.hidden = state.viewMode !== 'thumbnails';
  el.thumbSize.value = String(state.thumbSize);
  document.documentElement.style.setProperty('--thumb', `${state.thumbSize}px`);
  updateListHeader();
  updateSelectionTools();
  updateSidebarActive();
  renderTabs();
};
