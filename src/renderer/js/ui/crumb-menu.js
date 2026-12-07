import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { svg } from './icons.js';

let popup = null;
let anchor = null;
let requestToken = 0;

const close = () => {
  requestToken += 1;
  popup?.remove();
  popup = null;
  anchor?.classList.remove('open');
  anchor = null;
};

const folderOption = (folder, isOnPath, navigate) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sort-menu-option crumb-menu-option';
  btn.setAttribute('role', 'menuitem');
  btn.title = folder.path;
  const mark = document.createElement('span');
  mark.className = 'sort-menu-check';
  mark.textContent = isOnPath ? '✓' : '';
  const icon = document.createElement('span');
  icon.className = 'crumb-menu-icon';
  icon.innerHTML = svg('folder');
  const label = document.createElement('span');
  label.className = 'crumb-menu-label';
  label.textContent = folder.name;
  btn.append(mark, icon, label);
  btn.addEventListener('click', () => {
    close();
    navigate(folder.path);
  });
  return btn;
};

const message = (text) => {
  const node = document.createElement('div');
  node.className = 'crumb-menu-message';
  node.textContent = text;
  return node;
};

const place = () => {
  const rect = anchor.getBoundingClientRect();
  const { width } = popup.getBoundingClientRect();
  popup.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
  popup.style.top = `${rect.bottom + 4}px`;
  popup.style.maxHeight = `${Math.max(160, window.innerHeight - rect.bottom - 16)}px`;
};

// Lists the folders inside a breadcrumb folder; the one on the current path is checked.
const openCrumbMenu = async (crumb, navigate) => {
  close();
  const token = ++requestToken;
  anchor = crumb;
  crumb.classList.add('open');
  popup = document.createElement('div');
  popup.className = 'sort-menu crumb-menu';
  popup.setAttribute('role', 'menu');
  popup.addEventListener('click', (e) => e.stopPropagation());
  popup.addEventListener('contextmenu', (e) => e.preventDefault());
  popup.append(message('Loading…'));
  document.body.append(popup);
  place();

  const dirPath = crumb.dataset.path;
  try {
    const result = await api.list(dirPath, { showHidden: state.showHidden });
    if (token !== requestToken) return;
    const folders = result.entries
      .filter((entry) => entry.isDirectory)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    const prefix = dirPath === '/' ? '/' : `${dirPath}/`;
    const onPath = (folder) => state.path === folder.path || state.path.startsWith(`${folder.path}/`);
    popup.replaceChildren(
      ...(folders.length
        ? folders.map((folder) => folderOption(folder, folder.path.startsWith(prefix) && onPath(folder), navigate))
        : [message('No folders')]),
    );
  } catch (error) {
    if (token !== requestToken) return;
    popup.replaceChildren(message(`Cannot read folder: ${error.message}`));
  }
  place();
  popup.querySelector('.crumb-menu-option .sort-menu-check:not(:empty)')?.closest('button').scrollIntoView({ block: 'nearest' });
};

export const initCrumbMenu = (navigate) => {
  el.breadcrumb.addEventListener('contextmenu', (e) => {
    const crumb = e.target.closest('.crumb');
    e.preventDefault();
    if (!crumb || crumb.classList.contains('current') || !crumb.dataset.path) return;
    e.stopPropagation();
    void openCrumbMenu(crumb, navigate);
  });
  el.breadcrumb.addEventListener('scroll', close);
  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popup) close();
  });
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);
};
