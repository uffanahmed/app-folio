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
import { tagVirtualId, virtualTitle } from '../utils/virtual-views.js';

let navigateTo = null;
let renderToken = 0;

const TAG_COLORS = {
  Red: '#ff453a',
  Orange: '#ff9f0a',
  Yellow: '#ffd60a',
  Green: '#32d74b',
  Blue: '#0a84ff',
  Purple: '#bf5af2',
  Gray: '#8e8e93',
};

const createPlaceItem = ({ name, icon, color, path, place }) => {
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
  if (color) {
    const dot = document.createElement('span');
    dot.className = 'tag-dot';
    dot.style.setProperty('--tag-color', color);
    iconNode.append(dot);
  } else {
    iconNode.innerHTML = svg(icon);
  }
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

// Shows a generated file list (Recents, a tag) as a virtual folder, reusing the search-results list.
const showVirtual = async (virtual, load, { sortKey, sortDesc }) => {
  if (state.search?.virtual === virtual) return;
  await closeSearchPanel();
  leaveSearchResults();
  const id = `${virtual}:${Date.now()}`;
  const title = virtualTitle(virtual);
  state.search = {
    id,
    virtual,
    root: state.path,
    running: true,
    savedView: { mode: state.viewMode, thumbSize: state.thumbSize, sortKey: state.sortKey, sortDesc: state.sortDesc, groupKey: state.groupKey },
  };
  Object.assign(state, {
    viewMode: 'list',
    sortKey,
    sortDesc,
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
    const entries = await load();
    if (state.search?.id !== id) return;
    state.entries = entries;
    state.byPath = new Map(entries.map((entry) => [entry.path, entry]));
  } catch (error) {
    if (state.search?.id !== id) return;
    setStatus(`Could not load ${title}: ${error.message}`, true);
  }
  state.search.running = false;
  renderToolbar();
  renderList();
};

export const showRecents = () =>
  showVirtual('recents', () => api.recents(), { sortKey: 'accessedMs', sortDesc: true });

export const showTag = (tag) =>
  showVirtual(tagVirtualId(tag), () => api.tagged(tag), { sortKey: 'name', sortDesc: false });

const renderPlaces = async () => {
  const shared = await api.sharedFolder().catch(() => null);
  const items = [createPlaceItem({ name: 'Recents', icon: 'clock', place: 'recents' })];
  if (shared) items.push(createPlaceItem({ name: 'Shared', icon: 'shared', path: shared }));
  items[0].addEventListener('click', () => void showRecents());
  el.places.replaceChildren(...items);
};

// Finder's standard tags; each opens the files and folders carrying that tag.
const renderTags = () => {
  el.tags.replaceChildren(...Object.keys(TAG_COLORS).map((tag) => {
    const li = createPlaceItem({ name: tag, color: TAG_COLORS[tag], place: tagVirtualId(tag) });
    li.addEventListener('click', () => void showTag(tag));
    return li;
  }));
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
  renderTags();
  void renderPlaces().then(updateSidebarActive);
  void renderLocations();
  api.onPlacesChanged(() => void renderLocations());
};
