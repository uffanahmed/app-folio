import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { svg } from './icons.js';
import { openTab } from './tabs.js';
import { tabsEnabled } from '../settings.js';
import { syncPanelResizers } from './panel-resize.js';

const ICON_FOR_FAVORITE = {
  Home: 'home',
  Desktop: 'desktop',
  Documents: 'document',
  Downloads: 'download',
  Pictures: 'picture',
  Music: 'music',
  Movies: 'movie',
};

export const updateSidebarActive = () => {
  el.favorites.querySelectorAll('li').forEach((li) => {
    li.classList.toggle('active', li.dataset.path === state.path);
  });
};

const createFavoriteItem = (fav, onSelect) => {
  const li = document.createElement('li');
  li.title = fav.path;
  li.dataset.path = fav.path;

  const icon = document.createElement('span');
  icon.className = 'side-icon';
  icon.innerHTML = svg(ICON_FOR_FAVORITE[fav.name] ?? 'folder');

  const label = document.createElement('span');
  label.className = 'side-label';
  label.textContent = fav.name;

  li.append(icon, label);
  li.addEventListener('click', () => onSelect(fav.path));
  li.addEventListener('auxclick', (e) => {
    if (e.button === 1 && tabsEnabled()) openTab(fav.path);
  });
  li.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    api.showContextMenu({ source: 'sidebar', paths: [fav.path], openInTabPath: fav.path, pasteTarget: fav.path });
  });
  return li;
};

export const renderSidebar = async (onSelect) => {
  const favorites = await api.favorites();
  el.favorites.replaceChildren(...favorites.map((fav) => createFavoriteItem(fav, onSelect)));
  updateSidebarActive();
};

export const toggleSidebar = () => {
  el.sidebar.classList.toggle('collapsed');
  syncPanelResizers();
};
