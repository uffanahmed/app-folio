import { el } from '../dom.js';
import { state } from '../state.js';
import { LIST_COLUMNS, isListColumnVisible, listGridTemplate, setListColumnVisible, visibleListColumns } from '../views/list-columns.js';
import { renderList } from '../views/file-list.js';
import { sortBy } from './view-options.js';

let popup = null;

const close = () => {
  popup?.remove();
  popup = null;
};

const columnOption = (column) => {
  const checked = isListColumnVisible(column.id);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sort-menu-option';
  btn.setAttribute('role', 'menuitemcheckbox');
  btn.setAttribute('aria-checked', String(checked));
  btn.disabled = Boolean(column.locked);
  const mark = document.createElement('span');
  mark.className = 'sort-menu-check';
  mark.textContent = checked ? '✓' : '';
  const text = document.createElement('span');
  text.textContent = column.label;
  btn.append(mark, text);
  btn.addEventListener('click', () => {
    setListColumnVisible(column.id, !checked);
    updateListHeader();
    renderList();
    fillPopup();
  });
  return btn;
};

// Stays open after a toggle so several columns can be picked in one go.
const fillPopup = () => {
  const heading = document.createElement('div');
  heading.className = 'sort-menu-heading';
  heading.textContent = 'Columns';
  popup.replaceChildren(heading, ...LIST_COLUMNS.map(columnOption));
};

const openColumnMenu = (x, y) => {
  close();
  popup = document.createElement('div');
  popup.className = 'sort-menu column-menu';
  popup.setAttribute('role', 'menu');
  popup.addEventListener('click', (e) => e.stopPropagation());
  popup.addEventListener('contextmenu', (e) => e.preventDefault());
  fillPopup();
  document.body.append(popup);
  const { width, height } = popup.getBoundingClientRect();
  popup.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
  popup.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
};

const renderHeaderButtons = () => {
  el.listHeader.replaceChildren(...visibleListColumns().map((column) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.column = column.id;
    btn.dataset.sort = column.sortKey;
    btn.textContent = column.label;
    return btn;
  }));
};

// Rebuilds the header when the visible columns change and marks the sorted column.
export const updateListHeader = () => {
  el.listHeader.hidden = state.viewMode !== 'list';
  const ids = visibleListColumns().map((column) => column.id).join();
  if (el.listHeader.dataset.columns !== ids) {
    el.listHeader.dataset.columns = ids;
    renderHeaderButtons();
  }
  document.documentElement.style.setProperty('--list-columns', listGridTemplate());
  el.listHeader.querySelectorAll('button').forEach((btn) => {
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
  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popup) close();
  });
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
};
