import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { svg } from './icons.js';
import { openTab } from './tabs.js';
import { tabsEnabled } from '../settings.js';
import { setStatus } from './status.js';
import { renderList } from '../views/file-list.js';
import { renderToolbar } from './toolbar.js';
import { updateSidebarActive } from './sidebar.js';
import { leaveSearchResults } from '../utils/search-state.js';
import { closeSearchPanel } from './search.js';

let navigateTo = null;
let renderToken = 0;

const createPlaceItem = ({ name, icon, path, place }) => {
  const li = document.createElement('li');
  li.title = path ?? name;
  if (place) li.dataset.place = place;
  if (path) {
    li.dataset.path = path;
    li.dataset.favoriteType = 'builtin';
    li.dataset.isDirectory = 'true';
  }
  const iconNode = document.createElement('span');
  iconNode.className = 'side-icon';
  iconNode.innerHTML = svg(icon);
  const label = document.createElement('span');
  label.className = 'side-label';
  label.textContent = name;
  li.append(iconNode, label);
  if (path) {
    li.addEventListener('click', () => navigateTo?.(path));
    li.addEventListener('auxclick', (e) => {
      if (e.button === 1 && tabsEnabled()) openTab(path);
    });
  }
  return li;
};

const createEjectButton = (location) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'side-eject';
  btn.title = `Eject “${location.name}”`;
  btn.setAttribute('aria-label', btn.title);
  btn.innerHTML = svg('eject');
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    setStatus(`Ejecting “${location.name}”…`);
    try {
      await api.ejectVolume(location.path);
      setStatus(`Ejected “${location.name}”`);
      if (state.path === location.path || state.path.startsWith(`${location.path}/`)) navigateTo?.(await api.home());
      void renderLocations();
    } catch (error) {
      setStatus(`Could not eject “${location.name}”: ${error.message}`, true);
    }
  });
  return btn;
};

// Shows recently used files as a virtual folder, reusing the search-results list.
export const showRecents = async () => {
  if (state.search?.virtual === 'recents') return;
  await closeSearchPanel();
  leaveSearchResults();
  const id = `recents:${Date.now()}`;
  state.search = {
    id,
    virtual: 'recents',
    root: state.path,
    running: true,
    savedView: { mode: state.viewMode, thumbSize: state.thumbSize, sortKey: state.sortKey, sortDesc: state.sortDesc, groupKey: state.groupKey },
  };
  Object.assign(state, {
    viewMode: 'list',
    sortKey: 'accessedMs',
    sortDesc: true,
    groupKey: 'none',
    entries: [],
    byPath: new Map(),
    selected: new Set(),
    anchor: null,
    cursor: null,
  });
  renderToolbar();
  renderList();
  try {
    const entries = await api.recents();
    if (state.search?.id !== id) return;
    state.entries = entries;
    state.byPath = new Map(entries.map((entry) => [entry.path, entry]));
  } catch (error) {
    if (state.search?.id !== id) return;
    setStatus(`Could not load Recents: ${error.message}`, true);
  }
  state.search.running = false;
  renderToolbar();
  renderList();
};

const renderPlaces = async () => {
  const shared = await api.sharedFolder().catch(() => null);
  const items = [createPlaceItem({ name: 'Recents', icon: 'clock', place: 'recents' })];
  if (shared) items.push(createPlaceItem({ name: 'Shared', icon: 'shared', path: shared }));
  items[0].addEventListener('click', () => void showRecents());
  el.places.replaceChildren(...items);
};

export const renderLocations = async () => {
  const token = ++renderToken;
  const locations = await api.locations().catch(() => []);
  if (token !== renderToken) return;
  el.locations.replaceChildren(...locations.map((location) => {
    const li = createPlaceItem(location);
    if (location.ejectable) li.append(createEjectButton(location));
    return li;
  }));
  updateSidebarActive();
};

export const initPlaces = (navigate) => {
  navigateTo = navigate;
  void renderPlaces().then(updateSidebarActive);
  void renderLocations();
  api.onPlacesChanged(() => void renderLocations());
};
