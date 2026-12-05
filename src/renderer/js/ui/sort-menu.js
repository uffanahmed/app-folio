import { state } from '../state.js';
import { svg } from './icons.js';
import { setSortAndGroup } from './view-options.js';

const SORT_KEYS = [['name', 'Name'], ['createdMs', 'Date Created'], ['modifiedMs', 'Date Modified'], ['size', 'Size']];
const GROUP_KEYS = [['none', 'None'], ['type', 'Type'], ['size', 'Size'], ['created', 'Date Created'], ['modified', 'Date Modified']];

let popup = null;
let anchor = null;

const close = () => {
  popup?.remove();
  popup = null;
  anchor?.classList.remove('open');
  anchor = null;
};

const heading = (text) => {
  const h = document.createElement('div');
  h.className = 'sort-menu-heading';
  h.textContent = text;
  return h;
};

const separator = () => {
  const s = document.createElement('div');
  s.className = 'sort-menu-separator';
  return s;
};

const option = (label, checked, onSelect) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sort-menu-option';
  btn.setAttribute('role', 'menuitemradio');
  btn.setAttribute('aria-checked', String(checked));
  const mark = document.createElement('span');
  mark.className = 'sort-menu-check';
  mark.textContent = checked ? '✓' : '';
  const text = document.createElement('span');
  text.textContent = label;
  btn.append(mark, text);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    onSelect();
    close();
  });
  return btn;
};

const buildPopup = () => {
  const menu = document.createElement('div');
  menu.className = 'sort-menu';
  menu.setAttribute('role', 'menu');
  menu.addEventListener('click', (e) => e.stopPropagation());
  menu.append(
    heading('Sort by'),
    ...SORT_KEYS.map(([key, label]) => option(label, state.sortKey === key, () => setSortAndGroup({ sortKey: key }))),
    separator(),
    option('Ascending', !state.sortDesc, () => setSortAndGroup({ sortDesc: false })),
    option('Descending', state.sortDesc, () => setSortAndGroup({ sortDesc: true })),
    separator(),
    heading('Group by'),
    ...GROUP_KEYS.map(([key, label]) => option(label, state.groupKey === key, () => setSortAndGroup({ groupKey: key }))),
    separator(),
    option('Ascending', !state.groupDesc, () => setSortAndGroup({ groupDesc: false })),
    option('Descending', state.groupDesc, () => setSortAndGroup({ groupDesc: true })),
  );
  return menu;
};

const open = (button) => {
  close();
  anchor = button;
  button.classList.add('open');
  popup = buildPopup();
  document.body.append(popup);
  const rect = button.getBoundingClientRect();
  const { width, height } = popup.getBoundingClientRect();
  const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
  const top = rect.bottom + 4 + height > window.innerHeight ? Math.max(8, rect.top - height - 4) : rect.bottom + 4;
  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;
};

export const createSortMenuButton = () => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sort-menu-button';
  button.setAttribute('aria-haspopup', 'menu');
  const label = document.createElement('span');
  label.textContent = 'Sort & Group';
  const chevron = document.createElement('span');
  chevron.className = 'sort-menu-chevron';
  chevron.innerHTML = svg('chevron');
  button.append(label, chevron);
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (anchor === button) close();
    else open(button);
  });
  return button;
};

export const initSortMenu = () => {
  document.getElementById('sort-menu-slot').append(createSortMenuButton());
  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popup) close();
  });
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
};
