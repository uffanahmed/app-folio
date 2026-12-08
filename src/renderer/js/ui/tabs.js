import { el } from '../dom.js';
import { state } from '../state.js';
import { load } from '../navigation.js';
import { tabsEnabled, tabPathEnabled } from '../settings.js';
import { leaveSearchResults } from '../utils/search-state.js';
import { resolveDefaultView } from '../utils/default-view.js';
import { svg } from './icons.js';

// Each tab owns its own location, history and selection. The active tab's data lives in `state`;
// the others are kept here as snapshots and swapped in when activated.
let tabs = [];
let activeId = null;
let nextId = 1;
let draggedId = null;

const snapshot = () => ({
  path: state.path,
  history: [...state.history],
  historyIndex: state.historyIndex,
  selected: new Set(state.selected),
  anchor: state.anchor,
  cursor: state.cursor,
  columnRoot: state.columnRoot,
  viewMode: state.viewMode,
  thumbSize: state.thumbSize,
});

const restore = (tab) => {
  state.path = tab.path;
  state.history = [...tab.history];
  state.historyIndex = tab.historyIndex;
  state.selected = new Set(tab.selected);
  state.anchor = tab.anchor;
  state.cursor = tab.cursor;
  state.columnRoot = tab.columnRoot;
  state.viewMode = tab.viewMode;
  state.thumbSize = tab.thumbSize;
};

const ensureActiveTab = () => {
  if (activeId !== null) return;
  const tab = { id: nextId++, ...snapshot() };
  tabs = [tab];
  activeId = tab.id;
};

const saveActive = () => {
  leaveSearchResults();
  const tab = tabs.find((t) => t.id === activeId);
  if (tab) Object.assign(tab, snapshot());
};

// load() keeps the restored selection because state.path already matches the tab's folder.
const activate = (tab) => {
  activeId = tab.id;
  restore(tab);
  return load(state.path);
};

export const switchTab = (id) => {
  const target = tabs.find((t) => t.id === id);
  if (!target || id === activeId) return undefined;
  saveActive();
  return activate(target);
};

export const getTabPath = (id) => {
  const tab = tabs.find((item) => item.id === id);
  return id === activeId ? state.path : tab?.path ?? null;
};

export const listTabs = () =>
  tabs.map((tab) => {
    const path = getTabPath(tab.id);
    return { id: tab.id, label: titleFor(path), path, active: tab.id === activeId };
  });

// Opens next to the current tab, like Chrome.
export const openTab = (dirPath) => {
  ensureActiveTab();
  saveActive();
  const initialView = state.settings?.folderViewBehavior === 'default'
    ? resolveDefaultView()
    : { mode: state.viewMode, thumbSize: state.thumbSize };
  const tab = {
    id: nextId++,
    path: dirPath,
    history: [dirPath],
    historyIndex: 0,
    selected: new Set(),
    anchor: null,
    cursor: null,
    columnRoot: null,
    viewMode: initialView.mode,
    thumbSize: initialView.thumbSize,
  };
  const index = tabs.findIndex((t) => t.id === activeId);
  tabs.splice(index + 1, 0, tab);
  return activate(tab);
};

// Closing the active tab focuses its right neighbour (or the left one at the end). The last tab closes the window.
export const closeTab = (id = activeId) => {
  if (tabs.length <= 1) {
    window.close();
    return undefined;
  }
  const index = tabs.findIndex((t) => t.id === id);
  if (index < 0) return undefined;
  tabs.splice(index, 1);
  if (id !== activeId) {
    renderTabs();
    return undefined;
  }
  return activate(tabs[Math.min(index, tabs.length - 1)]);
};

export const cycleTab = (step) => {
  if (tabs.length < 2) return undefined;
  const index = tabs.findIndex((t) => t.id === activeId);
  return switchTab(tabs[(index + step + tabs.length) % tabs.length].id);
};

// Turning tabs off keeps only the current tab's state.
export const setTabsEnabled = (enabled) => {
  if (!enabled) {
    tabs = [];
    activeId = null;
  }
  renderTabs();
};

const titleFor = (dirPath) => dirPath.split('/').pop() || '/';
export const tabLabel = titleFor;

const createTabNode = (tab) => {
  const isActive = tab.id === activeId;
  const tabPath = isActive ? state.path : tab.path;

  const node = document.createElement('div');
  node.className = 'tab';
  node.classList.toggle('active', isActive);
  node.dataset.id = String(tab.id);
  node.draggable = true;
  node.title = tabPath;
  node.setAttribute('role', 'tab');
  node.setAttribute('aria-selected', String(isActive));

  const icon = document.createElement('span');
  icon.className = 'tab-icon';
  icon.innerHTML = svg('folder');

  const title = document.createElement('span');
  title.className = 'tab-title';
  title.textContent = titleFor(tabPath);

  const text = document.createElement('span');
  text.className = 'tab-text';
  text.append(title);

  if (tabPathEnabled()) {
    node.classList.add('with-path');
    const pathLine = document.createElement('span');
    pathLine.className = 'tab-path';
    // The inner span is isolated LTR so slashes keep their order; the RTL outer box makes the overflow ellipsis appear at the start.
    const pathText = document.createElement('span');
    pathText.textContent = tabPath;
    pathLine.append(pathText);
    text.append(pathLine);
  }

  const close = document.createElement('button');
  close.className = 'tab-close';
  close.title = 'Close tab (⌘W)';
  close.setAttribute('aria-label', `Close ${titleFor(tabPath)}`);
  close.innerHTML = svg('close');

  node.append(icon, text, close);
  return node;
};

export const renderTabs = () => {
  const enabled = tabsEnabled();
  el.tabbar.hidden = !enabled;
  if (!enabled) return;
  ensureActiveTab();
  el.tabs.replaceChildren(...tabs.map(createTabNode));
};

const tabIdOf = (event) => Number(event.target.closest('.tab')?.dataset.id) || null;

const moveTab = (fromId, toId, after) => {
  const from = tabs.findIndex((t) => t.id === fromId);
  if (from < 0 || fromId === toId) return;
  const [moved] = tabs.splice(from, 1);
  const to = tabs.findIndex((t) => t.id === toId);
  tabs.splice(after ? to + 1 : to, 0, moved);
  renderTabs();
};

export const initTabs = () => {
  el.newTabButton.addEventListener('click', () => openTab(state.home));

  el.tabs.addEventListener('click', (e) => {
    const id = tabIdOf(e);
    if (!id) return;
    if (e.target.closest('.tab-close')) closeTab(id);
    else switchTab(id);
  });

  // Middle-click closes a tab; double-clicking the empty strip opens one.
  el.tabs.addEventListener('auxclick', (e) => {
    const id = tabIdOf(e);
    if (id && e.button === 1) closeTab(id);
  });
  el.tabs.addEventListener('dblclick', (e) => {
    if (!e.target.closest('.tab')) openTab(state.home);
  });

  el.tabs.addEventListener('dragstart', (e) => {
    draggedId = tabIdOf(e);
    e.dataTransfer.effectAllowed = 'move';
  });
  el.tabs.addEventListener('dragover', (e) => {
    if (draggedId) e.preventDefault();
  });
  el.tabs.addEventListener('drop', (e) => {
    e.preventDefault();
    const target = e.target.closest('.tab');
    const toId = tabIdOf(e);
    if (draggedId && toId && target) {
      const { left, width } = target.getBoundingClientRect();
      moveTab(draggedId, toId, e.clientX > left + width / 2);
    }
    draggedId = null;
  });
  el.tabs.addEventListener('dragend', () => {
    draggedId = null;
  });
};
