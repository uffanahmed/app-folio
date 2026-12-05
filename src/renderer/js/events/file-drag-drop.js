import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { selectOnly } from '../selection.js';
import { getTabPath, switchTab } from '../ui/tabs.js';
import { load } from '../navigation.js';
import { setStatus } from '../ui/status.js';

const PATHS_TYPE = 'application/x-folio-paths';

const hasFolioPaths = (transfer) => transfer && Array.from(transfer.types).includes(PATHS_TYPE);

const getDraggedPaths = (transfer) => {
  if (!hasFolioPaths(transfer)) return [];
  try {
    const paths = JSON.parse(transfer.getData(PATHS_TYPE));
    return Array.isArray(paths) ? [...new Set(paths.filter((item) => typeof item === 'string'))] : [];
  } catch {
    return [];
  }
};

const handleDragStart = (event) => {
  if (event.target.closest('input, textarea, [contenteditable="true"]')) return;
  const item = event.target.closest('li[data-path]');
  if (!item || !event.dataTransfer) return;

  const itemPath = item.dataset.path;
  if (!state.selected.has(itemPath)) selectOnly(itemPath);
  const paths = state.selected.has(itemPath) ? [...state.selected] : [itemPath];
  event.dataTransfer.effectAllowed = 'copyMove';
  event.dataTransfer.setData(PATHS_TYPE, JSON.stringify(paths));
};

const clearDropTargets = () => {
  document.querySelectorAll('.drop-target').forEach((node) => node.classList.remove('drop-target'));
  el.favorites.classList.remove('drop-root');
};

const favoriteDropTarget = (target) => target.closest('li[data-group-id], li[data-path]');

const dragOver = (event, target) => {
  if (!hasFolioPaths(event.dataTransfer)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  clearDropTargets();
  if (target) target.classList.add('drop-target');
  else if (event.currentTarget === el.sidebar) el.favorites.classList.add('drop-root');
};

const reportTransfer = (mode, result, destinationLabel) => {
  const verb = mode === 'copy' ? 'Copied' : 'Moved';
  const summary = result.count
    ? `${verb} ${result.count} item${result.count === 1 ? '' : 's'} to ${destinationLabel}`
    : 'No items were transferred';
  const message = result.errors.length
    ? `${summary}; ${result.errors.length} failed: ${result.errors[0].message}`
    : summary;
  setStatus(message, result.errors.length > 0);
};

const addToFavoriteGroup = async (paths, group) => {
  const label = group?.querySelector('.side-label')?.textContent || 'Favorites';
  try {
    const result = await api.addFavoriteItems(group?.dataset.groupId ?? null, paths);
    if (result.added) {
      setStatus(`Added ${result.added} item${result.added === 1 ? '' : 's'} to ${label}`);
    } else {
      setStatus(`These items are already in ${label}`);
    }
  } catch (error) {
    setStatus(`Could not add items to ${label}: ${error.message}`, true);
  }
};

const transferTo = async (paths, destination, destinationLabel, tabId = null) => {
  if (!paths.length || !destination) return;
  try {
    const mode = await api.confirmTransfer(paths, destination, destinationLabel);
    if (!mode) return;
    const result = await api.transfer(paths, destination, mode);

    if (tabId !== null) {
      const activation = switchTab(tabId);
      if (activation) await activation;
      else await load(destination);
    } else {
      await load(state.path);
    }

    reportTransfer(mode, result, destinationLabel);
  } catch (error) {
    setStatus(`Could not transfer items: ${error.message}`, true);
  }
};

const onFavoriteDrop = (event) => {
  if (!hasFolioPaths(event.dataTransfer)) return;
  const target = favoriteDropTarget(event.target);
  event.preventDefault();
  const paths = getDraggedPaths(event.dataTransfer);
  clearDropTargets();
  if (!paths.length) return;
  if (!target) {
    void addToFavoriteGroup(paths, null);
    return;
  }
  if (target.dataset.groupId) {
    void addToFavoriteGroup(paths, target);
    return;
  }
  if (target.dataset.isDirectory === 'false') {
    setStatus('Drop items onto a folder or group');
    return;
  }
  const label = target.querySelector('.side-label')?.textContent || target.dataset.path;
  void transferTo(paths, target.dataset.path, label);
};

const onTabDrop = (event) => {
  const tab = event.target.closest('.tab[data-id]');
  if (!tab) return;
  event.preventDefault();
  const paths = getDraggedPaths(event.dataTransfer);
  clearDropTargets();
  if (!paths.length) return;
  const tabId = Number(tab.dataset.id);
  const destination = getTabPath(tabId);
  if (!destination) return;
  const label = tab.querySelector('.tab-title')?.textContent || destination;
  void transferTo(paths, destination, label, tabId);
};

export const initFileDragDrop = () => {
  el.list.addEventListener('dragstart', handleDragStart);
  el.list.addEventListener('dragend', clearDropTargets);

  const hover = (event) => dragOver(event, favoriteDropTarget(event.target));
  el.sidebar.addEventListener('dragenter', hover);
  el.sidebar.addEventListener('dragover', hover);
  el.sidebar.addEventListener('dragleave', (event) => {
    const target = favoriteDropTarget(event.target);
    if (target && !target.contains(event.relatedTarget)) target.classList.remove('drop-target');
    if (!el.sidebar.contains(event.relatedTarget)) el.favorites.classList.remove('drop-root');
  });
  el.sidebar.addEventListener('drop', onFavoriteDrop);

  el.tabs.addEventListener('dragenter', (event) => {
    const tab = event.target.closest('.tab[data-id]');
    if (tab) dragOver(event, tab);
  });
  el.tabs.addEventListener('dragover', (event) => {
    const tab = event.target.closest('.tab[data-id]');
    if (tab) dragOver(event, tab);
  });
  el.tabs.addEventListener('dragleave', (event) => {
    const tab = event.target.closest('.tab[data-id]');
    if (tab && !tab.contains(event.relatedTarget)) tab.classList.remove('drop-target');
  });
  el.tabs.addEventListener('drop', onTabDrop);
};
