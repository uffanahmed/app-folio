import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';

export const updateSidebarActive = () => {
  el.favorites.querySelectorAll('li').forEach((li) => {
    li.classList.toggle('active', li.dataset.path === state.path);
  });
};

export const renderSidebar = async (onSelect) => {
  const favorites = await api.favorites();
  el.favorites.replaceChildren(
    ...favorites.map((fav) => {
      const li = document.createElement('li');
      li.textContent = fav.name;
      li.title = fav.path;
      li.dataset.path = fav.path;
      li.addEventListener('click', () => onSelect(fav.path));
      return li;
    }),
  );
  updateSidebarActive();
};

export const toggleSidebar = () => el.sidebar.classList.toggle('collapsed');
