import { el } from '../dom.js';
import { state } from '../state.js';
import {
  LIST_COLUMNS,
  hasCustomListColumnWidths,
  isListColumnVisible,
  isListColumnSelectionDefault,
  listGridTemplate,
  resetListColumnVisibility,
  resetListColumnWidth,
  setListColumnVisible,
  setListColumnWidth,
  visibleListColumns,
} from '../views/list-columns.js';
import { renderList } from '../views/file-list.js';
import { sortBy } from './view-options.js';
import { on } from '../events/bus.js';

let popup = null;

const close = () => {
  popup?.remove();
  popup = null;
};

const applyGridTemplate = () => {
  document.documentElement.style.setProperty('--list-columns', listGridTemplate());
};

const menuButton = (label, onClick) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sort-menu-option';
  const mark = document.createElement('span');
  mark.className = 'sort-menu-check';
  const text = document.createElement('span');
  text.textContent = label;
  btn.append(mark, text);
  btn.addEventListener('click', onClick);
  return btn;
};

// Items are updated in place (not rebuilt) so the hovered row keeps its highlight after a toggle.
const syncColumnOptions = () => {
  popup?.querySelectorAll('[data-column]').forEach((btn) => {
    const checked = isListColumnVisible(btn.dataset.column);
    btn.setAttribute('aria-checked', String(checked));
    btn.querySelector('.sort-menu-check').textContent = checked ? '✓' : '';
  });
  const reset = popup?.querySelector('.column-menu-reset');
  if (reset) reset.hidden = !hasCustomListColumnWidths();
  const resetSelection = popup?.querySelector('[data-reset="selection"]');
  if (resetSelection) resetSelection.hidden = isListColumnSelectionDefault();
  const separator = popup?.querySelector('.column-menu-separator');
  if (separator) separator.hidden = reset?.hidden && resetSelection?.hidden;
};

const columnOption = (column) => {
  const btn = menuButton(column.label, () => {
    if (column.locked) return;
    setListColumnVisible(column.id, !isListColumnVisible(column.id));
    updateListHeader();
    renderList();
    syncColumnOptions();
  });
  btn.dataset.column = column.id;
  btn.setAttribute('role', 'menuitemcheckbox');
  if (column.locked) {
    btn.classList.add('locked');
    btn.setAttribute('aria-disabled', 'true');
    btn.title = 'Name is always shown';
  }
  return btn;
};

const openColumnMenu = (x, y) => {
  close();
  popup = document.createElement('div');
  popup.className = 'sort-menu column-menu';
  popup.setAttribute('role', 'menu');
  popup.addEventListener('click', (e) => e.stopPropagation());
  popup.addEventListener('contextmenu', (e) => e.preventDefault());

  const heading = document.createElement('div');
  heading.className = 'sort-menu-heading';
  heading.textContent = 'Columns';
  const separator = document.createElement('div');
  separator.className = 'sort-menu-separator column-menu-reset';
  const resetSelection = menuButton('Reset Column Selection', () => {
    resetListColumnVisibility();
    updateListHeader();
    renderList();
    syncColumnOptions();
  });
  resetSelection.dataset.reset = 'selection';
  const reset = menuButton('Reset Column Widths', () => {
    resetListColumnWidth();
    applyGridTemplate();
    close();
  });
  reset.classList.add('column-menu-reset');
  popup.append(heading, ...LIST_COLUMNS.map(columnOption), separator, resetSelection, reset);
  syncColumnOptions();
  document.body.append(popup);
  const { width, height } = popup.getBoundingClientRect();
  popup.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
  popup.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
};

// Drags the right edge of a header cell; the width is saved when the drag ends.
const startResize = (event, cell, columnId) => {
  event.preventDefault();
  event.stopPropagation();
  const handle = event.currentTarget;
  handle.setPointerCapture(event.pointerId);
  const startX = event.clientX;
  const startWidth = cell.getBoundingClientRect().width;
  document.documentElement.classList.add('resizing-column');

  const onMove = (e) => {
    setListColumnWidth(columnId, startWidth + e.clientX - startX, { persist: false });
    applyGridTemplate();
  };
  const onEnd = (e) => {
    handle.removeEventListener('pointermove', onMove);
    handle.removeEventListener('pointerup', onEnd);
    handle.removeEventListener('pointercancel', onEnd);
    document.documentElement.classList.remove('resizing-column');
    setListColumnWidth(columnId, startWidth + e.clientX - startX);
    applyGridTemplate();
  };
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onEnd);
  handle.addEventListener('pointercancel', onEnd);
};

const renderHeaderCells = () => {
  const columns = visibleListColumns();
  el.listHeader.replaceChildren(...columns.map((column, index) => {
    const cell = document.createElement('div');
    cell.className = 'list-header-cell';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.column = column.id;
    btn.dataset.sort = column.sortKey;
    btn.textContent = column.label;
    cell.append(btn);
    if (index < columns.length - 1) {
      const handle = document.createElement('span');
      handle.className = 'column-resizer';
      handle.title = 'Drag to resize, double-click to reset';
      handle.addEventListener('pointerdown', (e) => startResize(e, cell, column.id));
      handle.addEventListener('click', (e) => e.stopPropagation());
      handle.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        resetListColumnWidth(column.id);
        applyGridTemplate();
      });
      cell.append(handle);
    }
    return cell;
  }));
};

// The header sits outside the scrolling list, so it mirrors the list's horizontal scroll
// and reserves room for the list's scrollbar to keep the columns lined up.
const syncWithList = () => {
  el.listHeader.style.setProperty('--list-scrollbar', `${el.list.offsetWidth - el.list.clientWidth}px`);
  el.listHeader.scrollLeft = el.list.scrollLeft;
};

// Rebuilds the header when the visible columns change and marks the sorted column.
export const updateListHeader = () => {
  el.listHeader.hidden = state.viewMode !== 'list';
  const ids = visibleListColumns().map((column) => column.id).join();
  if (el.listHeader.dataset.columns !== ids) {
    el.listHeader.dataset.columns = ids;
    renderHeaderCells();
  }
  applyGridTemplate();
  syncWithList();
  el.listHeader.querySelectorAll('button[data-sort]').forEach((btn) => {
    const isActive = btn.dataset.sort === state.sortKey;
    btn.classList.toggle('sorted', isActive);
    btn.classList.toggle('desc', isActive && state.sortDesc);
  });
};

export const initListHeader = () => {
  el.listHeader.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-sort]');
    if (btn) sortBy(btn.dataset.sort);
  });
  el.listHeader.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openColumnMenu(e.clientX, e.clientY);
  });
  el.list.addEventListener('scroll', syncWithList, { passive: true });
  // Sideways scrolling over the header scrolls the list (the header itself only follows).
  el.listHeader.addEventListener('wheel', (e) => {
    if (!e.deltaX) return;
    el.list.scrollLeft += e.deltaX;
  }, { passive: true });
  on('list-rendered', syncWithList);
  window.addEventListener('resize', syncWithList);

  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popup) close();
  });
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
};
