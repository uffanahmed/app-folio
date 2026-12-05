import { el } from '../dom.js';
import { api } from '../api.js';
import { setStatus } from '../ui/status.js';

const NODE_TYPE = 'application/x-folio-favorite';
const NODE_SELECTOR = 'li[data-group-id], li[data-favorite-id]';
const INDICATORS = ['reorder-before', 'reorder-after', 'drop-target'];

let dragged = null;

const nodeId = (li) => li?.dataset.groupId ?? li?.dataset.favoriteId ?? null;
const parentIdOf = (li) => li.parentElement.closest('li[data-group-id]')?.dataset.groupId ?? null;
const isReorderDrag = (transfer) => dragged && transfer && Array.from(transfer.types).includes(NODE_TYPE);

const clearIndicators = () => {
  el.sidebar.querySelectorAll(INDICATORS.map((name) => `.${name}`).join(',')).forEach((node) => {
    node.classList.remove(...INDICATORS);
  });
  el.favorites.classList.remove('drop-root');
};

// Groups accept drops in their middle (inside) or near their edges (beside); pinned items only beside.
const zoneFor = (li, event) => {
  const isGroup = Boolean(li.dataset.groupId);
  const row = isGroup ? li.querySelector(':scope > .favorite-group-row') : li;
  const rect = row.getBoundingClientRect();
  const ratio = (event.clientY - rect.top) / rect.height;
  if (!isGroup) return ratio < 0.5 ? 'before' : 'after';
  return ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside';
};

const resolveDrop = (event) => {
  const target = event.target.closest(NODE_SELECTOR);
  if (!target) return { parentId: null, beforeId: null, indicator: null };
  if (target === dragged || dragged.contains(target)) return null;

  const zone = zoneFor(target, event);
  if (zone === 'inside') return { parentId: target.dataset.groupId, beforeId: null, indicator: [target, 'drop-target'] };
  if (zone === 'before') return { parentId: parentIdOf(target), beforeId: nodeId(target), indicator: [target, 'reorder-before'] };
  return {
    parentId: parentIdOf(target),
    beforeId: nodeId(target.nextElementSibling),
    indicator: [target, 'reorder-after'],
  };
};

const onDragOver = (event) => {
  if (!isReorderDrag(event.dataTransfer)) return;
  const drop = resolveDrop(event);
  clearIndicators();
  if (!drop) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  if (drop.indicator) drop.indicator[0].classList.add(drop.indicator[1]);
  else el.favorites.classList.add('drop-root');
};

const onDrop = async (event) => {
  if (!isReorderDrag(event.dataTransfer)) return;
  event.preventDefault();
  const drop = resolveDrop(event);
  const id = nodeId(dragged);
  clearIndicators();
  dragged = null;
  if (!drop) return;
  try {
    await api.moveFavoriteNode(id, drop.parentId, drop.beforeId);
  } catch (error) {
    setStatus(`Could not move favorite: ${error.message}`, true);
  }
};

export const initFavoriteReorder = () => {
  el.sidebar.addEventListener('dragstart', (event) => {
    const li = event.target.closest?.(NODE_SELECTOR);
    if (!li || !event.dataTransfer) return;
    dragged = li;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(NODE_TYPE, nodeId(li));
  });
  el.sidebar.addEventListener('dragend', () => {
    dragged = null;
    clearIndicators();
  });
  el.sidebar.addEventListener('dragenter', onDragOver);
  el.sidebar.addEventListener('dragover', onDragOver);
  el.sidebar.addEventListener('drop', onDrop);
};
