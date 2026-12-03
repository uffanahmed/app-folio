import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { TEXT_PREVIEW_LIMIT } from '../config.js';
import { mediaKind, mediaUrl } from '../utils/media.js';
import { svg } from './icons.js';
import { showError } from './status.js';
import { on } from '../events/bus.js';

let currentEntry = null;
let renderToken = 0;

const selectedEntry = () => (state.selected.size === 1 ? state.byPath.get([...state.selected][0]) : null);

const fallbackNode = (entry) => {
  const wrap = document.createElement('div');
  wrap.className = 'quick-look-fallback';
  const big = document.createElement('div');
  big.className = 'quick-look-big-icon';
  big.innerHTML = svg(entry.isDirectory ? 'folder' : 'document');
  const note = document.createElement('p');
  note.textContent = 'No preview available for this file.';
  wrap.append(big, note);
  return wrap;
};

const mediaNode = (tag, entry) => {
  const node = document.createElement(tag);
  node.controls = true;
  node.src = mediaUrl(entry.path);
  return node;
};

const textNode = async (entry, token) => {
  const pre = document.createElement('pre');
  pre.className = 'quick-look-text';
  const response = await fetch(mediaUrl(entry.path));
  const text = await response.text();
  if (token === renderToken) pre.textContent = text;
  return pre;
};

// Builds the preview for one entry. Stale renders are discarded via renderToken.
const buildContent = async (entry, token) => {
  switch (mediaKind(entry)) {
    case 'image': {
      const img = document.createElement('img');
      img.alt = '';
      img.src = mediaUrl(entry.path);
      return img;
    }
    case 'video':
      return mediaNode('video', entry);
    case 'audio':
      return mediaNode('audio', entry);
    case 'pdf': {
      const frame = document.createElement('iframe');
      frame.title = entry.name;
      frame.src = mediaUrl(entry.path);
      return frame;
    }
    case 'text':
      return entry.size <= TEXT_PREVIEW_LIMIT ? textNode(entry, token) : fallbackNode(entry);
    default:
      return fallbackNode(entry);
  }
};

const showEntry = async (entry) => {
  const token = ++renderToken;
  currentEntry = entry;
  el.quickLookTitle.textContent = entry.name;
  el.quickLookBody.replaceChildren();
  const node = await buildContent(entry, token).catch(() => fallbackNode(entry));
  if (token === renderToken) el.quickLookBody.replaceChildren(node);
};

export const isQuickLookOpen = () => !el.quickLook.hidden;

export const closeQuickLook = () => {
  renderToken += 1;
  el.quickLook.hidden = true;
  el.quickLookBody.replaceChildren();
  currentEntry = null;
};

export const openQuickLook = () => {
  const entry = selectedEntry();
  if (!entry) return;
  el.quickLook.hidden = false;
  showEntry(entry);
};

export const toggleQuickLook = () => (isQuickLookOpen() ? closeQuickLook() : openQuickLook());

// Keeps the overlay in sync when the selection moves while it is open.
export const refreshQuickLook = () => {
  if (!isQuickLookOpen()) return;
  const entry = selectedEntry();
  if (!entry) closeQuickLook();
  else if (entry.path !== currentEntry?.path) showEntry(entry);
};

export const initQuickLook = () => {
  on('selection-changed', refreshQuickLook);
  el.quickLookClose.addEventListener('click', closeQuickLook);
  el.quickLookOpen.addEventListener('click', async () => {
    if (!currentEntry) return;
    const error = await api.open(currentEntry.path);
    if (error) showError(`Could not open "${currentEntry.name}": ${error}`);
  });
  el.quickLook.addEventListener('click', (e) => {
    if (e.target === el.quickLook || e.target === el.quickLookBody) closeQuickLook();
  });
};
