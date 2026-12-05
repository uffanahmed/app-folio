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
};

const dragOver = (event, target) => {
  if (!hasFolioPaths(event.dataTransfer)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  clearDropTargets();
  target?.classList.add('drop-target');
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
  const favorite = event.target.closest('li[data-path]');
  if (!favorite) return;
  event.preventDefault();
  const paths = getDraggedPaths(event.dataTransfer);
  clearDropTargets();
  if (!paths.length) return;
  const label = favorite.querySelector('.side-label')?.textContent || favorite.dataset.path;
  void transferTo(paths, favorite.dataset.path, label);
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

  el.favorites.addEventListener('dragenter', (event) => {
    const favorite = event.target.closest('li[data-path]');
    if (favorite) dragOver(event, favorite);
  });
  el.favorites.addEventListener('dragover', (event) => {
    const favorite = event.target.closest('li[data-path]');
    if (favorite) dragOver(event, favorite);
  });
  el.favorites.addEventListener('dragleave', (event) => {
    const favorite = event.target.closest('li[data-path]');
    if (favorite && !favorite.contains(event.relatedTarget)) favorite.classList.remove('drop-target');
  });
  el.favorites.addEventListener('drop', onFavoriteDrop);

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
