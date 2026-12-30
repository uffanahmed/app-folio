import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { svg } from './icons.js';
import { openTab } from './tabs.js';
import { tabsEnabled } from '../settings.js';
import { syncPanelResizers } from './panel-resize.js';
import { setStatus } from './status.js';
import { askForName } from './name-dialog.js';

const ICON_FOR_FAVORITE = {
  Home: 'home',
  Desktop: 'desktop',
  Documents: 'document',
  Downloads: 'download',
  Pictures: 'picture',
  Music: 'music',
  Movies: 'movie',
  Applications: 'apps',
};
const collapsedGroups = new Set();
let selectFavorite = null;
let renderToken = 0;

export const updateSidebarActive = () => {
  const virtual = state.search?.virtual;
  el.sidebar.querySelectorAll('li').forEach((li) => {
    const active = li.dataset.place ? li.dataset.place === virtual : !virtual && li.dataset.path === state.path;
    li.classList.toggle('active', active);
  });
};

const createFavoriteItem = (fav, onSelect, { custom = false, parentGroupId = null } = {}) => {
  const li = document.createElement('li');
  li.dataset.favoriteType = custom ? 'favorite' : 'builtin';
  li.dataset.isDirectory = String(fav.isDirectory !== false);
  li.title = fav.path;
  li.dataset.path = fav.path;
  if (custom) {
    li.dataset.favoriteId = fav.id;
    li.dataset.parentGroupId = parentGroupId ?? '';
    li.draggable = true;
  }

  const icon = document.createElement('span');
  icon.className = 'side-icon';
  icon.innerHTML = svg(fav.builtin ? (ICON_FOR_FAVORITE[fav.name] ?? 'folder') : (fav.isDirectory ? 'folder' : 'document'));

  const label = document.createElement('span');
  label.className = 'side-label';
  label.textContent = fav.name;

  li.append(icon, label);
  li.addEventListener('click', async () => {
    if (fav.isDirectory === false) {
      try {
        const error = await api.open(fav.path);
        if (error) setStatus(`Could not open "${fav.name}": ${error}`, true);
      } catch (error) {
        setStatus(`Could not open "${fav.name}": ${error.message}`, true);
      }
      return;
    }
    onSelect(fav.path);
  });
  li.addEventListener('auxclick', (e) => {
    if (e.button === 1 && fav.isDirectory !== false && tabsEnabled()) openTab(fav.path);
  });
  return li;
};

const createNode = (node, onSelect, parentGroupId) =>
  node.type === 'group'
    ? createGroupItem(node, onSelect)
    : createFavoriteItem(node, onSelect, { custom: true, parentGroupId });

function createGroupItem(group, onSelect) {
  const li = document.createElement('li');
  li.className = 'favorite-group';
  li.dataset.favoriteType = 'group';
  li.dataset.groupId = group.id;
  li.draggable = true;

  const row = document.createElement('button');
  row.className = 'favorite-group-row';
  row.type = 'button';
  row.setAttribute('aria-expanded', String(!collapsedGroups.has(group.id)));
  row.setAttribute('aria-label', `${collapsedGroups.has(group.id) ? 'Expand' : 'Collapse'} ${group.name}`);

  const toggle = document.createElement('span');
  toggle.className = 'favorite-group-chevron';
  toggle.innerHTML = svg('chevron');

  const icon = document.createElement('span');
  icon.className = 'side-icon';
  icon.innerHTML = svg('folder');

  const label = document.createElement('span');
  label.className = 'side-label';
  label.textContent = group.name;

  const children = document.createElement('ul');
  children.className = 'favorite-group-children';
  children.hidden = collapsedGroups.has(group.id);
  children.append(...group.children.map((child) => createNode(child, onSelect, group.id)));

  const toggleGroup = () => {
    if (children.hidden) collapsedGroups.delete(group.id);
    else collapsedGroups.add(group.id);
    children.hidden = !children.hidden;
    row.setAttribute('aria-expanded', String(!children.hidden));
    row.setAttribute('aria-label', `${children.hidden ? 'Expand' : 'Collapse'} ${group.name}`);
  };
  row.addEventListener('click', toggleGroup);
  row.append(toggle, icon, label);
  li.append(row, children);
  return li;
}

export const initSidebar = () => {
  el.addFavoriteGroupButton.addEventListener('click', () =>
    handleSidebarContextAction({ action: 'createRootGroup', itemType: 'root' }),
  );
  el.sidebar.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    if (event.target.closest('li[data-place], #smart-folders')) return;
    const item = event.target.closest('li[data-favorite-type]');
    if (!item || !el.sidebar.contains(item)) {
      api.showContextMenu({ source: 'sidebar', itemType: 'root' });
      return;
    }

    if (item.dataset.favoriteType === 'group') {
      api.showContextMenu({
        source: 'sidebar',
        itemType: 'group',
        groupId: item.dataset.groupId,
        groupName: item.querySelector('.side-label')?.textContent,
      });
      return;
    }

    api.showContextMenu({
      source: 'sidebar',
      itemType: item.dataset.favoriteType,
      paths: [item.dataset.path],
      isDirectory: item.dataset.isDirectory === 'true',
      favoriteId: item.dataset.favoriteId,
      openInTabPath: item.dataset.isDirectory === 'true' ? item.dataset.path : null,
      pasteTarget: item.dataset.path,
    });
  });
};

export const renderSidebar = async (onSelect) => {
  selectFavorite = onSelect;
  const token = ++renderToken;
  const groups = await api.favoriteGroups();
  if (token !== renderToken) return;
  el.favorites.replaceChildren(
    ...groups.map((node) => createNode(node, onSelect, null)),
  );
  updateSidebarActive();
};

export const handleSidebarContextAction = async ({ action, itemType, groupId, groupName, favoriteId, paths = [], isDirectory }) => {
  const path = paths[0];
  if (action === 'open') {
    try {
      if (isDirectory !== false) return selectFavorite?.(path);
      const error = await api.open(path);
      if (error) setStatus(`Could not open "${path}": ${error}`, true);
    } catch (error) {
      setStatus(`Could not open "${path}": ${error.message}`, true);
    }
    return undefined;
  }
  if (action === 'openInNewTab' && isDirectory && tabsEnabled()) return openTab(path);

  try {
    if (action === 'createRootGroup' || action === 'createChildGroup') {
      const name = await askForName({ title: 'New Group', label: 'Group name', confirmLabel: 'Create' });
      if (name === null) return;
      await api.createFavoriteGroup(action === 'createRootGroup' ? null : groupId, name);
      setStatus(`Created group "${name.trim()}"`);
    } else if (action === 'renameGroup') {
      const name = await askForName({
        title: 'Rename Group',
        label: 'Group name',
        value: groupName ?? '',
        confirmLabel: 'Rename',
      });
      if (name === null) return;
      await api.renameFavoriteGroup(groupId, name);
      setStatus(`Renamed group to "${name.trim()}"`);
    } else if (action === 'removeNode') {
      const label = itemType === 'group' ? `group "${groupName}" and all its contents` : 'this favorite';
      if (!window.confirm(`Remove ${label}?`)) return;
      await api.deleteFavoriteNode(itemType === 'group' ? groupId : favoriteId);
      setStatus('Removed from Favorites');
    }
  } catch (error) {
    setStatus(`Could not update Favorites: ${error.message}`, true);
  }
};

export const toggleSidebar = () => {
  el.sidebar.classList.toggle('collapsed');
  syncPanelResizers();
};
