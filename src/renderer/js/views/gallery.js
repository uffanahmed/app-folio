import { el } from '../dom.js';
import { state } from '../state.js';
import { formatDate, formatSize } from '../utils/format.js';
import { on } from '../events/bus.js';
import { createLargePreview, kindLabel } from './large-preview.js';

let stagedPath = null;

const caption = (entry) => {
  const wrap = document.createElement('div');
  wrap.className = 'gallery-caption';
  const name = document.createElement('div');
  name.className = 'gallery-name';
  name.textContent = entry.name;
  const meta = document.createElement('div');
  meta.className = 'gallery-meta';
  const size = entry.isDirectory ? '' : ` · ${formatSize(entry.size)}`;
  meta.textContent = `${kindLabel(entry)}${size} · ${formatDate(entry.modifiedMs)}`;
  wrap.append(name, meta);
  return wrap;
};

const renderStage = () => {
  const visible = state.viewMode === 'gallery' && state.entries.length > 0;
  el.galleryStage.hidden = !visible;
  if (!visible) {
    stagedPath = null;
    el.galleryStage.replaceChildren();
    return;
  }
  const focusPath = state.cursor && state.selected.has(state.cursor) ? state.cursor : [...state.selected][0];
  const entry = state.byPath.get(focusPath);
  if (!entry) {
    stagedPath = null;
    el.galleryStage.replaceChildren();
    return;
  }
  if (entry.path === stagedPath) return;
  stagedPath = entry.path;
  el.galleryStage.replaceChildren(createLargePreview(entry, { playable: true }), caption(entry));
  el.list.querySelector(`li[data-path="${CSS.escape(entry.path)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
};

export const initGallery = () => {
  on('list-rendered', () => {
    stagedPath = null;
  });
  on('selection-changed', renderStage);
};
