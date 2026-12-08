import { el } from '../dom.js';
import { state } from '../state.js';
import { setSelection } from '../selection.js';
import { normalizeRect, rectsIntersect } from '../utils/geometry.js';

// Small movements are treated as clicks, so a plain click on empty space still clears the selection.
const DRAG_THRESHOLD = 4;
let boxSelected = false;

// True once after a box selection, so the click that ends the drag doesn't clear it.
export const consumeMarqueeClick = () => {
  const was = boxSelected;
  boxSelected = false;
  return was;
};

const itemsIn = (rect) =>
  [...el.list.querySelectorAll('li[data-path]')]
    .filter((li) => rectsIntersect(rect, li.getBoundingClientRect()))
    .map((li) => li.dataset.path);

export const initMarquee = () => {
  el.list.addEventListener('mousedown', (e) => {
    boxSelected = false;
    // Only empty space starts a box, so dragging an item still starts a file drag.
    if (e.button !== 0 || e.target.closest('li[data-path]')) return;
    const bounds = el.list.getBoundingClientRect();
    // Clicks on the scrollbar belong to the scrollbar.
    if (e.clientX - bounds.left >= el.list.clientWidth) return;

    // Modifier-drag adds to the current selection instead of replacing it.
    const base = e.metaKey || e.ctrlKey || e.shiftKey ? [...state.selected] : [];
    const start = { x: e.clientX, y: e.clientY };
    let box = null;
    let pending = null;

    const paint = () => {
      pending = null;
      const rect = normalizeRect(start.x, start.y, lastX, lastY);
      Object.assign(box.style, {
        left: `${rect.left - bounds.left + el.list.scrollLeft}px`,
        top: `${rect.top - bounds.top + el.list.scrollTop}px`,
        width: `${rect.right - rect.left}px`,
        height: `${rect.bottom - rect.top}px`,
      });
      setSelection([...new Set([...base, ...itemsIn(rect)])]);
    };

    let lastX = start.x;
    let lastY = start.y;
    const onMove = (ev) => {
      lastX = ev.clientX;
      lastY = ev.clientY;
      if (!box) {
        if (Math.hypot(lastX - start.x, lastY - start.y) < DRAG_THRESHOLD) return;
        box = document.createElement('div');
        box.className = 'marquee';
        el.list.append(box);
      }
      if (pending === null) pending = requestAnimationFrame(paint);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (pending !== null) cancelAnimationFrame(pending);
      if (box) {
        box.remove();
        boxSelected = true;
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
};
