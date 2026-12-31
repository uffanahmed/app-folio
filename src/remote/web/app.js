import { filesFromDrop, filesFromInput, uploadFiles } from './uploads.js';
import { highlightLines, languageFor } from './highlight.js';

const $ = (id) => document.getElementById(id);
const enc = encodeURIComponent;

const VIEW_KEY = 'folio.remote.view';
const HIDDEN_KEY = 'folio.remote.showHidden';
const THUMB_KINDS = new Set(['image', 'video', 'pdf']);
const KIND_LABEL = { folder: 'Folder', image: 'Image', video: 'Video', audio: 'Audio', pdf: 'PDF', text: 'Text', file: 'Document' };
const TEXT_PREVIEW_BYTES = 262144;
const TEXT_EDIT_BYTES = 1048576;
const LEGACY_BOOKMARK_KEY = 'folio.remote.bookmarks';
const DRAG_MIME = 'application/x-folio-path';

const ICON_PATHS = {
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
  newFolder: ['M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M12 10.5v5M9.5 13h5'],
  file: ['M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M14 3v5h5'],
  image: ['M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M3 16l5-5 4 4 3-3 6 6', 'M15 8.5h.01'],
  video: ['M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M16 10l5-3v10l-5-3'],
  audio: ['M9 18V6l10-2v12', 'M6.5 18.5a2.5 2.5 0 1 0 0-.01', 'M16.5 16.5a2.5 2.5 0 1 0 0-.01'],
  pdf: ['M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M14 3v5h5', 'M8 15h2a1.5 1.5 0 0 0 0-3H8v6'],
  text: ['M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M14 3v5h5', 'M9 13h6M9 17h6'],
  back: ['M15 18l-6-6 6-6'],
  forward: ['M9 18l6-6-6-6'],
  up: ['M6 15l6-6 6 6'],
  home: ['M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z'],
  list: ['M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01'],
  icons: ['M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'],
  thumbnails: ['M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z'],
  columns: ['M4 4h5v16H4zM10 4h5v16h-5zM16 4h4v16h-4z'],
  gallery: ['M3 5h18v14H3z', 'M3 15l5-5 4 4 3-3 6 6', 'M15 9h.01'],
  settings: ['M4 7h10M18 7h2M4 17h2M10 17h10', 'M14 5v4M6 15v4'],
  refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
  logout: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 8l-4 4 4 4', 'M6 12h11'],
  download: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  upload: ['M12 16V4', 'M7 9l5-5 5 5', 'M5 20h14'],
  copy: ['M9 9h11v11H9z', 'M5 15V5h10'],
  cut: ['M6 6l12 12', 'M18 6L6 18', 'M4 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0', 'M4 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0'],
  paste: ['M9 4h6v3H9z', 'M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v6', 'M12 7.5h.01'],
  bookmark: ['M6 3h12v18l-6-4-6 4z'],
  eye: ['M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
  edit: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  duplicate: ['M8 8h12v12H8z', 'M16 8V4H4v12h4'],
  search: ['M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z', 'M16 16l5 5'],
  select: ['M4 4h16v16H4z', 'M8 12.5l3 3 5-6'],
  undo: ['M9 14L4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
  link: ['M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1', 'M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'],
  archive: ['M3 4h18v4H3z', 'M5 8v12h14V8', 'M10 12h4'],
  maximize: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'],
  restore: ['M9 4v5H4', 'M15 4v5h5', 'M9 20v-5H4', 'M15 20v-5h5'],
  minimize: ['M5 12h14'],
};

const state = {
  roots: [],
  places: [],
  bookmarks: [],
  recent: [],
  tabs: { items: [{ path: '' }], active: 0 },
  path: '',
  navToken: 0,
  entries: [],
  history: [],
  forward: [],
  view: localStorage.getItem(VIEW_KEY) || 'list',
  sort: { key: 'name', dir: 1 },
  focus: 0,
  previewPath: null,
  previewEntry: null,
  // Files minimized to the dock, oldest first. Each one is reopened from the dock.
  minimized: [],
  previewOffset: { x: 0, y: 0 },
  editing: null,
  listings: new Map(),
  selected: new Set(),
  showHidden: localStorage.getItem(HIDDEN_KEY) === '1',
  theme: 'system',
  groupBy: 'none',
  known: new Map(),
  clipboard: null,
  query: '',
  deep: false,
  results: null,
  selectMode: false,
  trashMode: false,
  trashItems: [],
  trashSelected: new Set(),
};

/* ---------- helpers ---------- */

function svg(paths) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
}

function h(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...kids.flat().filter((kid) => kid != null && kid !== false));
  return node;
}

function iconNode(kind) {
  const span = h('span', { class: 'ico' });
  span.innerHTML = svg(ICON_PATHS[kind] ?? ICON_PATHS.file);
  return span;
}

function art(entry, large) {
  const box = h('span', { class: `art ${entry.kind}` });
  if (large && THUMB_KINDS.has(entry.kind)) {
    const img = h('img', { src: `/api/thumb?path=${enc(entry.path)}`, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => box.replaceChildren(iconNode(entry.kind)));
    box.append(img);
    if (entry.kind === 'video') box.append(h('span', { class: 'play-badge' }));
  } else {
    box.append(iconNode(entry.kind));
  }
  return box;
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${i > 0 && value < 10 ? value.toFixed(1) : Math.round(value)} ${units[i]}`;
}

const formatDate = (ms) => (ms ? new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const rootEntry = (root) => ({ name: root.name, path: root.path, isDirectory: true, kind: 'folder', size: 0, modifiedMs: 0 });

// Remembers entries by path so actions on a selection can read their names and kinds.
function remember(entries) {
  for (const entry of entries) state.known.set(entry.path, entry);
}

// Data attributes shared by every view so drag, selection, and context menus can find the entry.
function entryAttrs(entry) {
  const attrs = { 'data-path': entry.path, 'data-name': entry.name };
  if (entry.isDirectory) {
    attrs['data-folder'] = '1';
    attrs.draggable = 'true';
  }
  return attrs;
}

let toastTimer = 0;
function toast(message, isError = false) {
  const node = $('toast');
  node.textContent = message;
  node.classList.toggle('error', isError);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    node.textContent = '';
  }, 3200);
}

function post(url, body) {
  return api(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Folio-Request': '1' },
    body: JSON.stringify(body),
  });
}

function setStatus(message, isError = false) {
  const p = $('status');
  p.textContent = message || '';
  p.hidden = !message;
  p.classList.toggle('error', isError);
}

/* ---------- path model ---------- */

function rootOf(path) {
  return [...state.roots]
    .sort((a, b) => b.path.length - a.path.length)
    .find((root) => path === root.path || path.startsWith(root.path.endsWith('/') ? root.path : `${root.path}/`));
}

// Returns every directory from the shared root down to `path`, inclusive.
function ancestry() {
  if (state.path === '') return [];
  const root = rootOf(state.path);
  if (!root) return [state.path];
  const chain = [root.path];
  let current = root.path;
  for (const segment of state.path.slice(root.path.length).split('/').filter(Boolean)) {
    current = current.endsWith('/') ? `${current}${segment}` : `${current}/${segment}`;
    chain.push(current);
  }
  return chain;
}

function parentOf(path) {
  if (path === '') return null;
  const root = rootOf(path);
  if (root && root.path === path) return '';
  const index = path.lastIndexOf('/');
  return index <= 0 ? '/' : path.slice(0, index);
}

function baseName(path) {
  const root = rootOf(path);
  if (root && root.path === path) return root.name;
  return path.slice(path.lastIndexOf('/') + 1);
}

function sortEntries(list) {
  const { key, dir } = state.sort;
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  const compare = {
    name: byName,
    modified: (a, b) => a.modifiedMs - b.modifiedMs || byName(a, b),
    size: (a, b) => a.size - b.size || byName(a, b),
    kind: (a, b) => KIND_LABEL[a.kind].localeCompare(KIND_LABEL[b.kind]) || byName(a, b),
  }[key];
  const rank = state.groupBy === 'none' ? null : groupRank;
  return [...list].sort((a, b) => {
    if (b.isDirectory !== a.isDirectory) return b.isDirectory - a.isDirectory;
    if (rank) {
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return dir * (ra < rb ? -1 : 1);
    }
    return dir * compare(a, b);
  });
}

const DATE_GROUPS = ['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older'];

// Group order for the current setting: kind label, or how recently the item changed.
function groupRank(entry) {
  if (state.groupBy === 'kind') return KIND_LABEL[entry.kind];
  const day = 24 * 60 * 60 * 1000;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (entry.modifiedMs >= start) return 0;
  if (entry.modifiedMs >= start - day) return 1;
  if (entry.modifiedMs >= start - 6 * day) return 2;
  if (entry.modifiedMs >= start - 29 * day) return 3;
  return 4;
}

function groupLabel(entry) {
  return state.groupBy === 'date' ? DATE_GROUPS[groupRank(entry)] : groupRank(entry);
}

// Inserts a heading whenever the group changes. Items stay in one flat order, so keyboard indexes still match visible().
function withGroupHeads(items, build) {
  const nodes = [];
  let last = null;
  items.forEach((entry, index) => {
    if (state.groupBy !== 'none') {
      const label = groupLabel(entry);
      if (label !== last) {
        nodes.push(h('div', { class: 'group-head', text: label }));
        last = label;
      }
    }
    nodes.push(build(entry, index));
  });
  return nodes;
}

// The entries the current view shows, in display order. Keyboard focus indexes into this list.
function visible() {
  if (state.path === '') return state.roots.map(rootEntry);
  if (state.deep && state.query.trim()) return sortEntries(state.results ?? []);
  const needle = state.query.trim().toLowerCase();
  return sortEntries(needle ? state.entries.filter((entry) => entry.name.toLowerCase().includes(needle)) : state.entries);
}

/* ---------- api ---------- */

async function api(url, options = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...options });
  const body = res.headers.get('Content-Type')?.includes('application/json') ? await res.json() : null;
  if (res.status === 401 && url !== '/api/login') showLogin('Your session ended. Sign in again.');
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body;
}

/* ---------- loading and navigation ---------- */

async function load(target, focusName = null) {
  const token = ++state.navToken;
  state.trashMode = false;
  state.listings.clear();
  setStatus('Loading…');
  try {
    const [rootsBody, listBody] = await Promise.all([
      api('/api/roots'),
      target === '' ? null : api(listUrl(target)),
    ]);
    if (token !== state.navToken) return;
    state.roots = rootsBody.roots;
    state.places = rootsBody.places ?? [];
    renderBookmarks();
    if (target !== state.path) clearSearch();
    state.path = target;
    syncActiveTab();
    state.entries = listBody?.entries ?? [];
    const names = visible();
    const index = focusName ? names.findIndex((entry) => entry.name === focusName) : -1;
    state.focus = Math.max(0, index);
    remember(visible());
    state.selected = new Set(visible()[state.focus] ? [visible()[state.focus].path] : []);
    renderAll();
  } catch (error) {
    if (token === state.navToken) setStatus(error.message, true);
  }
}

function navigate(target, focusName = null) {
  if (target === state.path && !state.trashMode) return;
  state.history.push(state.path);
  state.forward = [];
  if (target) recordRecent(target);
  load(target, focusName);
}

function goBack() {
  if (!state.history.length) return;
  state.forward.push(state.path);
  load(state.history.pop());
}

function goForward() {
  if (!state.forward.length) return;
  state.history.push(state.path);
  load(state.forward.pop());
}

function goUp() {
  const parent = parentOf(state.path);
  if (parent === null) return;
  load(parent, baseName(state.path));
}

function refresh() {
  if (state.trashMode) {
    loadTrash();
    return;
  }
  load(state.path, visible()[state.focus]?.name ?? null);
}

function listUrl(dir) {
  return `/api/list?path=${enc(dir)}&hidden=${state.showHidden ? 1 : 0}`;
}

function toggleHidden() {
  state.showHidden = !state.showHidden;
  localStorage.setItem(HIDDEN_KEY, state.showHidden ? '1' : '0');
  syncHiddenButton();
  refresh();
}

function syncHiddenButton() {
  const button = $('btn-hidden');
  button.classList.toggle('is-on', state.showHidden);
  button.setAttribute('aria-pressed', String(state.showHidden));
}

function select(index) {
  const items = visible();
  if (!items.length) return;
  state.focus = Math.min(Math.max(index, 0), items.length - 1);
  state.selected = new Set([items[state.focus].path]);
  markFocus();
}

// Mouse selection: Shift extends a range, Cmd/Ctrl toggles one item, a plain click selects only that item.
function pick(index, event = {}) {
  const items = visible();
  const entry = items[index];
  if (!entry) return;
  if (state.selectMode && !event.shiftKey) {
    const next = new Set(state.selected);
    if (next.has(entry.path)) next.delete(entry.path);
    else next.add(entry.path);
    state.selected = next;
    state.focus = index;
    markFocus();
    return;
  }
  if (event.shiftKey) {
    const from = Math.min(state.focus, index);
    const to = Math.max(state.focus, index);
    state.selected = new Set(items.slice(from, to + 1).map((item) => item.path));
    markFocus();
  } else if (event.metaKey || event.ctrlKey) {
    const next = new Set(state.selected);
    if (next.has(entry.path)) next.delete(entry.path);
    else next.add(entry.path);
    state.selected = next;
    state.focus = index;
    markFocus();
  } else {
    select(index);
  }
}

function selectAll() {
  state.selected = new Set(visible().map((entry) => entry.path));
  markFocus();
  return true;
}

/* ---------- search ---------- */

let searchTimer = 0;
let searchToken = 0;

function openSearch() {
  if (state.path === '') return;
  $('search-bar').hidden = false;
  $('btn-search').setAttribute('aria-pressed', 'true');
  $('search-input').focus();
  $('search-input').select();
}

function clearSearch() {
  clearTimeout(searchTimer);
  searchToken += 1;
  state.query = '';
  state.deep = false;
  state.results = null;
  $('search-input').value = '';
  $('search-deep').checked = false;
  $('search-bar').hidden = true;
  $('btn-search').setAttribute('aria-pressed', 'false');
}

function closeSearch() {
  clearSearch();
  renderAll();
}

// Filtering the current folder is instant. "Include subfolders" asks the server for a bounded recursive search.
function onSearchInput() {
  state.query = $('search-input').value;
  state.focus = 0;
  scheduleDeepSearch();
  renderView();
  renderCount();
}

function scheduleDeepSearch() {
  clearTimeout(searchTimer);
  const token = ++searchToken;
  const query = state.query.trim();
  state.results = null;
  if (!state.deep || !query) return;
  setStatus('Searching…');
  searchTimer = setTimeout(async () => {
    try {
      const body = await api(`/api/search?path=${enc(state.path)}&q=${enc(query)}&hidden=${state.showHidden ? 1 : 0}`);
      if (token !== searchToken) return;
      remember(body.entries);
      state.results = body.entries;
      state.focus = 0;
      renderView();
      renderCount();
    } catch (error) {
      if (token !== searchToken) return;
      state.results = [];
      toast(error.message, true);
      renderView();
      renderCount();
    }
  }, 250);
}

/* ---------- touch selection ---------- */

function setSelectMode(on) {
  state.selectMode = on;
  document.body.classList.toggle('select-mode', on);
  $('btn-select').setAttribute('aria-pressed', String(on));
  if (!on) state.selected = new Set();
  markFocus();
}

// The bottom bar appears in touch selection mode and offers the actions that act on the selected items.
function renderSelectBar() {
  const bar = $('select-bar');
  bar.hidden = !state.selectMode || state.trashMode;
  if (bar.hidden) return;
  const count = state.selected.size;
  $('select-count').textContent = count ? `${count} selected` : 'Tap items to select';
  for (const id of ['select-copy', 'select-cut', 'select-delete', 'select-download']) $(id).disabled = count === 0;
  $('select-paste').hidden = !state.clipboard || state.path === '';
}

function moveFocus(delta) {
  select(state.focus + delta);
}

function activate(index) {
  if (state.selectMode) return;
  const entry = visible()[index];
  if (!entry) return;
  if (entry.isDirectory) navigate(entry.path);
  else openPreview(entry);
}

function activateFocused() {
  activate(state.focus);
}

function previewFocused() {
  const entry = visible()[state.focus];
  if (entry && !entry.isDirectory) openPreview(entry);
}

function setSort(key) {
  const focused = visible()[state.focus]?.name;
  state.sort = state.sort.key === key ? { key, dir: -state.sort.dir } : { key, dir: 1 };
  renderView();
  const index = visible().findIndex((entry) => entry.name === focused);
  state.focus = Math.max(0, index);
  markFocus();
}

function setView(view) {
  state.view = view;
  localStorage.setItem(VIEW_KEY, view);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (document.startViewTransition && !reduceMotion) document.startViewTransition(() => renderAll());
  else renderAll();
}

/* ---------- rendering ---------- */

function renderAll() {
  renderTabs();
  renderCrumbs();
  renderToolbar();
  renderView();
  renderCount();
}

/* ---------- tabs ---------- */

const MAX_TABS = 12;

function tabLabel(tab) {
  if (!tab.path) return 'Start';
  return tab.path.split('/').filter(Boolean).pop() || '/';
}

async function loadTabs() {
  try {
    const { tabs } = await api('/api/tabs');
    state.tabs = tabs;
  } catch (error) {
    console.warn('Could not load tabs', error);
  }
}

function saveTabs() {
  post('/api/tabs', state.tabs).catch((error) => console.warn('Could not save tabs', error));
}

// Keeps the active tab pointing at the folder being shown.
function syncActiveTab() {
  const tab = state.tabs.items[state.tabs.active];
  if (!tab || tab.path === state.path) return;
  tab.path = state.path;
  saveTabs();
}

function switchTab(index) {
  if (index === state.tabs.active || !state.tabs.items[index]) return;
  state.tabs.active = index;
  saveTabs();
  load(state.tabs.items[index].path);
}

function addTab() {
  if (state.tabs.items.length >= MAX_TABS) return toast(`You can open up to ${MAX_TABS} tabs`, true);
  state.tabs.items.push({ path: state.path });
  state.tabs.active = state.tabs.items.length - 1;
  saveTabs();
  renderTabs();
}

function closeTab(index) {
  if (state.tabs.items.length <= 1) return;
  state.tabs.items.splice(index, 1);
  if (state.tabs.active >= index && state.tabs.active > 0) state.tabs.active -= 1;
  const target = state.tabs.items[state.tabs.active];
  saveTabs();
  if (target.path !== state.path) load(target.path);
  else renderTabs();
}

function renderTabs() {
  const bar = $('tab-bar');
  const { items, active } = state.tabs;
  bar.replaceChildren(
    ...items.map((tab, index) => {
      const label = tabLabel(tab);
      return h('div', {
        class: `tab${index === active ? ' is-active' : ''}`,
        role: 'tab',
        tabindex: 0,
        'aria-selected': index === active ? 'true' : 'false',
        title: tab.path || 'Start',
        onclick: () => switchTab(index),
        onkeydown: (event) => {
          if (event.key === 'Enter') switchTab(index);
        },
      },
      h('span', { class: 'tab-name', text: label }),
      items.length > 1
        ? h('button', {
          type: 'button',
          class: 'tab-close icon-btn',
          title: `Close ${label}`,
          'aria-label': `Close ${label}`,
          onclick: (event) => {
            event.stopPropagation();
            closeTab(index);
          },
        }, '×')
        : null);
    }),
    h('button', {
      type: 'button',
      class: 'tab-add icon-btn',
      title: 'New tab',
      'aria-label': 'New tab',
      disabled: items.length >= MAX_TABS,
      onclick: addTab,
    }, '+'));
}

function renderCrumbs() {
  if (state.trashMode) {
    $('crumbs').replaceChildren(
      h('button', { type: 'button', class: 'crumb', onclick: () => navigate(''), text: 'Locations' }),
      h('span', { class: 'sep', 'aria-hidden': 'true', text: '›' }),
      h('span', { class: 'crumb current', text: 'Folio Trash' }),
    );
    return;
  }
  const crumbs = [{ label: 'Locations', path: '' }];
  if (state.path) {
    const chain = ancestry();
    chain.forEach((path, index) => {
      const label = index === 0 ? (rootOf(state.path)?.name ?? baseName(path)) : baseName(path);
      crumbs.push({ label, path });
    });
  }
  const nodes = [];
  crumbs.forEach((crumb, index) => {
    if (index > 0) nodes.push(h('span', { class: 'sep', 'aria-hidden': 'true', text: '›' }));
    nodes.push(h('button', {
      type: 'button',
      class: `crumb${index === crumbs.length - 1 ? ' current' : ''}`,
      onclick: () => navigate(crumb.path),
      text: crumb.label,
    }));
  });
  $('crumbs').replaceChildren(...nodes);
  // Keep the current folder visible when the path is wider than a phone screen.
  $('crumbs').scrollLeft = $('crumbs').scrollWidth;
}

function renderToolbar() {
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.view === state.view));
  });
  const folderActions = !state.trashMode && state.path !== '';
  $('btn-upload').disabled = !folderActions;
  $('btn-newfolder').disabled = !folderActions;
  $('btn-search').disabled = !folderActions;
  $('btn-trash').setAttribute('aria-pressed', String(state.trashMode));
  $('btn-back').disabled = state.history.length === 0;
  $('btn-forward').disabled = state.forward.length === 0;
  $('btn-up').disabled = parentOf(state.path) === null;
}

function renderCount() {
  const count = state.trashMode ? state.trashItems.length : visible().length;
  $('count').textContent = count ? `${count} item${count === 1 ? '' : 's'}` : '';
}

function renderView() {
  if (state.trashMode) {
    renderTrash();
    return;
  }
  const view = $('view');
  view.dataset.mode = state.view;
  if (state.view === 'columns') {
    renderColumns();
    return;
  }
  const items = visible();
  if (!items.length) {
    view.replaceChildren();
    const query = state.query.trim();
    if (query && state.path !== '') {
      setStatus(state.deep && state.results === null ? 'Searching…' : `No matches for “${query}”.`);
      return;
    }
    setStatus(state.path === '' ? 'No shared locations yet. Turn on folders in the Folio control panel on your Mac.' : 'This folder is empty.');
    return;
  }
  setStatus('');
  view.replaceChildren(state.view === 'gallery' ? galleryNode(items) : state.view === 'list' ? listNode(items) : gridNode(items, state.view === 'thumbnails'));
  markFocus();
}

function sortHead(key, label) {
  const active = state.sort.key === key;
  return h('button', {
    type: 'button',
    class: `cell head-cell${active ? ' active' : ''}`,
    onclick: () => setSort(key),
  }, label, active ? h('span', { class: 'sort-arrow', text: state.sort.dir > 0 ? '↑' : '↓' }) : null);
}

function listNode(items) {
  const head = h('div', { class: 'row head' },
    sortHead('name', 'Name'),
    sortHead('modified', 'Date Modified'),
    sortHead('size', 'Size'),
    sortHead('kind', 'Kind'));
  const rows = withGroupHeads(items, (entry, index) => h('div', {
    class: 'row',
    'data-index': index,
    ...entryAttrs(entry),
    onclick: (event) => pick(index, event),
    ondblclick: () => activate(index),
  },
  h('div', { class: 'cell name' }, art(entry, false), h('span', { class: 'label', text: entry.name })),
  h('div', { class: 'cell muted', text: formatDate(entry.modifiedMs) }),
  h('div', { class: 'cell muted', text: entry.isDirectory ? '—' : formatBytes(entry.size) }),
  h('div', { class: 'cell muted', text: KIND_LABEL[entry.kind] })));
  return h('div', { class: 'list' }, head, ...rows);
}

function gridNode(items, thumbs) {
  const tiles = withGroupHeads(items, (entry, index) => h('div', {
    class: 'tile',
    'data-index': index,
    ...entryAttrs(entry),
    title: entry.name,
    onclick: (event) => pick(index, event),
    ondblclick: () => activate(index),
  }, art(entry, thumbs), h('span', { class: 'label', text: entry.name })));
  return h('div', { class: thumbs ? 'grid thumbs' : 'grid icons' }, ...tiles);
}

function columnRow(entry, { selected, focusIndex }) {
  const isFocused = focusIndex !== undefined;
  return h('div', {
    class: `col-row${selected ? ' is-open' : ''}`,
    'data-index': isFocused ? focusIndex : null,
    'data-dir': isFocused ? null : entry.path,
    ...entryAttrs(entry),
    onclick: (event) => (isFocused ? pick(focusIndex, event) : (entry.isDirectory ? navigate(entry.path) : openPreview(entry))),
    ondblclick: isFocused ? () => activate(focusIndex) : null,
  }, art(entry, false), h('span', { class: 'label', text: entry.name }),
  entry.isDirectory ? h('span', { class: 'chevron', 'aria-hidden': 'true', text: '›' }) : null);
}

async function renderColumns() {
  const token = state.navToken;
  const chain = ancestry();
  const columns = [{ entries: state.roots.map(rootEntry), selected: chain[0] ?? null, last: chain.length === 0 }];
  try {
    for (let i = 0; i < chain.length; i += 1) {
      const last = i === chain.length - 1;
      const entries = last ? visible() : sortEntries((await listing(chain[i])));
      if (token !== state.navToken) return;
      columns.push({ entries, selected: last ? null : chain[i + 1], last });
    }
  } catch (error) {
    // A folder in the chain could not be listed. Show why instead of staying on "Loading…".
    if (token === state.navToken) setStatus(error.message, true);
    return;
  }
  if (token !== state.navToken) return;
  if (!visible().length) setStatus(state.path === '' ? 'No shared locations yet.' : 'This folder is empty.');
  else setStatus('');
  const nodes = columns.map((column) => h('div', { class: 'col' },
    ...column.entries.map((entry, index) => columnRow(entry, {
      selected: column.selected === entry.path,
      focusIndex: column.last ? index : undefined,
    }))));
  const container = h('div', { class: 'columns' }, ...nodes);
  $('view').replaceChildren(container);
  container.scrollLeft = container.scrollWidth;
  markFocus();
}

async function listing(dir) {
  if (!state.listings.has(dir)) {
    const request = api(listUrl(dir)).then((body) => {
      remember(body.entries);
      return body.entries;
    });
    state.listings.set(dir, request);
    // Failed listings are not cached, so a later refresh can retry them.
    request.catch(() => state.listings.delete(dir));
  }
  return state.listings.get(dir);
}

function markFocus() {
  const view = $('view');
  const cut = state.clipboard?.op === 'cut' ? new Set(state.clipboard.paths) : new Set();
  view.querySelectorAll('[data-index]').forEach((node) => {
    const active = Number(node.dataset.index) === state.focus;
    node.classList.toggle('is-focus', active);
    node.setAttribute('aria-selected', String(active));
  });
  view.querySelectorAll('[data-path]').forEach((node) => {
    node.classList.toggle('is-selected', state.selected.has(node.dataset.path));
    node.classList.toggle('is-cut', cut.has(node.dataset.path));
  });
  view.querySelector('.is-focus')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (state.view === 'gallery') renderGalleryStage();
  renderSelectBar();
}

function galleryNode(items) {
  const stage = h('div', { class: 'gallery-stage' });
  const strip = items.map((entry, index) => h('div', {
    class: 'gallery-thumb',
    'data-index': index,
    ...entryAttrs(entry),
    title: entry.name,
    onclick: (event) => pick(index, event),
    ondblclick: () => activate(index),
  }, art(entry, true)));
  return h('div', { class: 'gallery' }, stage, h('div', { class: 'gallery-strip' }, ...strip));
}

// Shows the focused entry large. Videos use native controls, and images fall back to an icon if they fail to load.
function renderGalleryStage() {
  const stage = $('view').querySelector('.gallery-stage');
  if (!stage) return;
  const entry = visible()[state.focus];
  if (!entry) {
    stage.replaceChildren();
    return;
  }
  const src = `/api/file?path=${enc(entry.path)}`;
  let media;
  if (entry.isDirectory) {
    media = h('div', { class: 'gallery-icon' }, iconNode('folder'));
  } else if (entry.kind === 'image') {
    media = h('img', { class: 'gallery-media', src, alt: entry.name });
    media.addEventListener('error', () => media.replaceWith(h('div', { class: 'gallery-icon' }, iconNode(entry.kind))));
  } else if (entry.kind === 'video') {
    media = h('video', { class: 'gallery-media', src, controls: true, muted: true, preload: 'metadata' });
  } else {
    media = h('div', { class: 'gallery-icon' }, iconNode(entry.kind));
  }
  const open = () => (entry.isDirectory ? navigate(entry.path) : openPreview(entry));
  stage.replaceChildren(
    h('div', { class: 'gallery-view', onclick: open, title: entry.isDirectory ? 'Open folder' : 'Open preview' }, media),
    h('div', { class: 'gallery-caption' },
      h('span', { class: 'label', text: entry.name }),
      h('span', { class: 'muted', text: entry.isDirectory ? KIND_LABEL.folder : `${KIND_LABEL[entry.kind] ?? 'File'} · ${formatBytes(entry.size)}` })));
  // Video controls must not open the preview, so clicks on the player are ignored.
  stage.querySelector('video')?.addEventListener('click', (event) => event.stopPropagation());
}


function gridColumns() {
  const items = [...$('view').querySelectorAll('[data-index]')];
  if (items.length < 2) return 1;
  const top = items[0].offsetTop;
  const wrap = items.findIndex((node, index) => index > 0 && node.offsetTop !== top);
  return wrap < 0 ? items.length : wrap;
}

/* ---------- preview ---------- */

function openPreview(entry) {
  if (state.editing?.dirty) {
    toast('Save or cancel your changes first', true);
    return;
  }
  if (!entry.isDirectory) recordRecent(entry.path);
  state.editing = null;
  state.previewPath = entry.path;
  state.previewEntry = entry;
  renderDock();
  $('preview-title').textContent = entry.name;
  $('preview-download').href = `/api/file?path=${enc(entry.path)}&download=1`;
  $('preview-edit').hidden = !(entry.kind === 'text' && entry.size <= TEXT_EDIT_BYTES);
  $('preview-body').replaceChildren(previewContent(entry));
  $('preview').hidden = false;
  setPreviewMaximized(false);
  resetPreviewPosition();
}

function closePreview({ persist = true, keepInDock = false } = {}) {
  if ($('preview').hidden) return;
  if (state.editing?.dirty) {
    toast('Save or cancel your changes first', true);
    return;
  }
  // Closing the window (X or Esc) removes an open file from the dock; an outside click keeps it there.
  const before = state.minimized.length;
  if (!keepInDock) state.minimized = state.minimized.filter((item) => item.path !== state.previewPath);
  state.editing = null;
  $('preview').hidden = true;
  $('preview-body').replaceChildren();
  state.previewPath = null;
  state.previewEntry = null;
  renderDock();
  if (persist && state.minimized.length !== before) persistMinimized();
}

// The preview is a floating window. It can be maximized to fill the browser, minimized to the dock at the bottom,
// resized from its corner, and dragged by its header.
function setPreviewMaximized(on) {
  $('preview').classList.toggle('is-max', on);
  const button = $('preview-maximize');
  button.innerHTML = svg(ICON_PATHS[on ? 'restore' : 'maximize']);
  button.title = on ? 'Restore size' : 'Maximize';
  button.setAttribute('aria-label', button.title);
}

function togglePreviewMaximized() {
  setPreviewMaximized(!$('preview').classList.contains('is-max'));
}

// Moves the open preview into the dock. Returns false when unsaved edits block it.
function minimizePreview() {
  const entry = state.previewEntry;
  if (!entry) return true;
  if (state.editing?.dirty) {
    toast('Save or cancel your changes first', true);
    return false;
  }
  // Stop media so audio does not keep playing from the dock.
  $('preview-body').querySelectorAll('video, audio').forEach((media) => media.pause());
  state.editing = null;
  $('preview').hidden = true;
  $('preview-body').replaceChildren();
  state.previewPath = null;
  state.previewEntry = null;
  state.minimized = state.minimized.some((item) => item.path === entry.path)
    ? state.minimized.map((item) => (item.path === entry.path ? entry : item))
    : [...state.minimized, entry];
  renderDock();
  persistMinimized();
  return true;
}

// Shows a minimized file again. If another preview is open, that one goes to the dock first.
function restoreMinimized(path) {
  if (path === state.previewPath) return;
  const entry = state.minimized.find((item) => item.path === path);
  if (!entry) return;
  if (!$('preview').hidden && !minimizePreview()) return;
  openPreview(entry);
}

function closeMinimized(path) {
  // Closing the file that is open in the window also closes the window.
  if (path === state.previewPath) {
    closePreview();
    return;
  }
  state.minimized = state.minimized.filter((item) => item.path !== path);
  renderDock();
  persistMinimized();
}

function closeAllMinimized() {
  // Closing the open window is only needed when its file is one of the dock chips.
  if (state.minimized.some((item) => item.path === state.previewPath)) {
    if (state.editing?.dirty) {
      toast('Save or cancel your changes first', true);
      return;
    }
    closePreview({ persist: false });
  }
  state.minimized = [];
  renderDock();
  persistMinimized();
}

// The dock list is stored on the Mac, so it survives sign-out and shows in any signed-in browser.
async function persistMinimized() {
  try {
    await api('/api/minimized', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Folio-Request': '1' },
      body: JSON.stringify({ minimized: state.minimized }),
    });
  } catch (error) {
    toast(error.message, true);
  }
}

async function loadMinimized() {
  try {
    state.minimized = (await api('/api/minimized')).minimized;
  } catch (error) {
    toast(error.message, true);
  }
  renderDock();
}

// One chip per minimized file, plus a close-all button. The dock is hidden when empty and lifts the app above it when shown.
function renderDock() {
  const dock = $('preview-dock');
  dock.hidden = state.minimized.length === 0;
  $('app').classList.toggle('has-dock', !dock.hidden);
  const chips = state.minimized.map((entry) => {
    const close = h('button', {
      type: 'button',
      class: 'icon-btn dock-close',
      title: `Close ${entry.name}`,
      'aria-label': `Close ${entry.name}`,
      onclick: () => closeMinimized(entry.path),
    });
    close.innerHTML = svg(ICON_PATHS.close);
    return h('div', { class: `dock-item${entry.path === state.previewPath ? ' is-open' : ''}` },
      h('button', {
        type: 'button',
        class: 'preview-dock-name',
        title: `Restore ${entry.name}`,
        onclick: () => restoreMinimized(entry.path),
      }, iconNode(entry.kind), h('span', { text: entry.name })),
      close);
  });
  const icon = h('span');
  icon.innerHTML = svg(ICON_PATHS.close);
  const closeAll = h('button', {
    type: 'button',
    class: 'dock-close-all',
    title: 'Close all minimized files',
    onclick: closeAllMinimized,
  }, icon, h('span', { text: 'Close all' }));
  dock.replaceChildren(h('div', { class: 'dock-list' }, ...chips), closeAll);
}

function resetPreviewPosition() {
  state.previewOffset = { x: 0, y: 0 };
  $('preview').querySelector('.preview-card').style.translate = '';
}

function setupPreviewWindow() {
  const card = $('preview').querySelector('.preview-card');
  const head = card.querySelector('.preview-head');
  let drag = null;
  head.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.target.closest('button, a') || $('preview').classList.contains('is-max')) return;
    drag = { x: event.clientX, y: event.clientY, left: state.previewOffset.x, top: state.previewOffset.y };
    head.setPointerCapture(event.pointerId);
  });
  head.addEventListener('pointermove', (event) => {
    if (!drag) return;
    state.previewOffset = { x: drag.left + event.clientX - drag.x, y: drag.top + event.clientY - drag.y };
    card.style.translate = `${state.previewOffset.x}px ${state.previewOffset.y}px`;
  });
  const endDrag = () => {
    drag = null;
  };
  head.addEventListener('pointerup', endDrag);
  head.addEventListener('pointercancel', endDrag);
  head.addEventListener('dblclick', (event) => {
    if (!event.target.closest('button, a')) togglePreviewMaximized();
  });
}

// Opens the text editor in the preview. Saving reloads the preview so it shows what is on disk.
async function startEdit(entry) {
  let text;
  try {
    const res = await fetch(`/api/file?path=${enc(entry.path)}`, { credentials: 'same-origin' });
    if (res.status === 401) {
      showLogin('Your session ended. Sign in again.');
      return;
    }
    if (!res.ok) throw new Error('Could not open this file for editing.');
    text = await res.text();
  } catch (error) {
    toast(error.message, true);
    return;
  }
  if (state.previewPath !== entry.path) return;
  const editor = h('textarea', { class: 'editor', spellcheck: 'false', 'aria-label': `Edit ${entry.name}` });
  editor.value = text;
  state.editing = { path: entry.path, entry, dirty: false };
  editor.addEventListener('input', () => {
    state.editing.dirty = true;
  });
  editor.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveEdit(editor);
    }
  });
  $('preview-edit').hidden = true;
  $('preview-body').replaceChildren(h('div', { class: 'editor-wrap' },
    editor,
    h('div', { class: 'editor-bar' },
      h('span', { class: 'muted', text: '⌘S to save' }),
      h('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: cancelEdit }),
      h('button', { type: 'button', class: 'btn primary', text: 'Save', onclick: () => saveEdit(editor) }),
    ),
  ));
  editor.focus();
}

async function saveEdit(editor) {
  const editing = state.editing;
  if (!editing) return;
  try {
    await post('/api/write', { path: editing.path, content: editor.value });
    toast('Saved');
    state.editing = null;
    openPreview(editing.entry);
    refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function cancelEdit() {
  const editing = state.editing;
  if (!editing) return;
  if (editing.dirty) {
    const discard = await openDialog({ title: 'Discard changes?', body: 'Your edits to this file have not been saved.', okLabel: 'Discard', danger: true });
    if (!discard) return;
  }
  state.editing = null;
  openPreview(editing.entry);
}

function stepPreview(delta) {
  const files = visible().filter((entry) => !entry.isDirectory);
  const index = files.findIndex((entry) => entry.path === state.previewPath);
  const next = files[index + delta];
  if (index >= 0 && next) openPreview(next);
}

function previewContent(entry) {
  const src = `/api/file?path=${enc(entry.path)}`;
  // Files without a known type are tried as text. Binary content falls back to the download panel in loadText.
  const kind = entry.kind === 'file' ? 'text' : entry.kind;
  switch (kind) {
    case 'image':
      return h('img', { class: 'media', src, alt: entry.name });
    case 'video':
      return h('video', { class: 'media', src, controls: true, autoplay: true, playsinline: true });
    case 'audio':
      return h('div', { class: 'audio-wrap' }, iconNode('audio'), h('audio', { src, controls: true, autoplay: true }));
    case 'pdf':
      return h('iframe', { class: 'frame', src, title: entry.name });
    case 'text': {
      const pre = h('pre', { class: 'preview-text', text: 'Loading…' });
      loadText(entry, pre);
      return pre;
    }
    default:
      return unavailablePreview(entry);
  }
}

function unavailablePreview(entry) {
  return h('div', { class: 'nopreview' },
    iconNode(entry.kind),
    h('p', { text: 'Preview is not available. Please download this file to preview it.' }),
    h('a', { class: 'btn primary', href: `/api/file?path=${enc(entry.path)}&download=1`, text: 'Download' }));
}

async function loadText(entry, pre) {
  try {
    const res = await fetch(`/api/file?path=${enc(entry.path)}`, {
      credentials: 'same-origin',
      headers: { Range: `bytes=0-${TEXT_PREVIEW_BYTES - 1}` },
    });
    if (res.status === 401) {
      showLogin('Your session ended. Sign in again.');
      return;
    }
    if (!pre.isConnected) return;
    if (res.status === 416) {
      pre.textContent = '(empty file)';
      return;
    }
    if (!res.ok) throw new Error('Could not load this file.');
    const text = await res.text();
    if (text.includes('\u0000')) {
      pre.replaceWith(unavailablePreview(entry));
      return;
    }
    const total = Number(res.headers.get('Content-Range')?.split('/')[1] ?? 0);
    const note = total > TEXT_PREVIEW_BYTES ? `\n\n— showing the first ${formatBytes(TEXT_PREVIEW_BYTES)} —` : '';
    // Every text file gets numbered lines. Known languages also get syntax colours.
    const language = languageFor(entry.name);
    const source = text.replace(/\r\n?/g, '\n');
    const lines = language ? highlightLines(source, language) : source.split('\n').map((line) => [{ text: line }]);
    pre.classList.add('code');
    pre.replaceChildren(...lines.map(codeLine), note);
  } catch (error) {
    if (pre.isConnected) pre.textContent = error.message;
  }
}

// One numbered line of highlighted code. Tokens with no type are plain text.
function codeLine(tokens) {
  return h('span', { class: 'code-line' }, ...tokens.map((token) => (token.type ? h('span', { class: `tok-${token.type}`, text: token.text }) : token.text)));
}

/* ---------- auth ---------- */

function showLogin(message = '') {
  state.editing = null;
  // Cleared before closePreview so signing out does not overwrite the saved dock on the Mac.
  state.minimized = [];
  closePreview({ persist: false });
  renderDock();
  $('app').hidden = true;
  $('login').hidden = false;
  $('login-error').textContent = message;
  $('login-pass').focus();
}

async function enter() {
  $('login').hidden = true;
  $('app').hidden = false;
  state.history = [];
  state.forward = [];
  await loadBookmarks();
  await loadMinimized();
  await loadRecent();
  await loadSettings();
  await applyPendingLoginTheme();
  await loadTabs();
  await load(state.tabs.items[state.tabs.active].path);
}

// Saved settings win over the browser-local preferences from the header buttons.
async function loadSettings() {
  try {
    const { settings } = await api('/api/settings');
    state.view = settings.view;
    state.sort = { key: settings.sortKey, dir: settings.sortDir };
    state.showHidden = settings.showHidden;
    state.theme = settings.theme;
    state.groupBy = settings.groupBy;
    applyTheme();
    syncHiddenButton();
    renderToolbar();
  } catch (error) {
    if (error.message !== 'Sign in required') console.warn('Could not load settings', error);
  }
}

// "system" removes the attribute so the CSS media query decides.
function applyTheme(theme = state.theme) {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
}

const LOGIN_THEME_KEY = 'folio.remote.loginTheme';
const THEME_OPTIONS = [['system', 'System'], ['dark', 'Dark'], ['light', 'Light']];

// The login page has no server settings yet, so its theme choice is kept in the browser
// and saved to the Mac after sign-in (see applyPendingLoginTheme).
function setupLoginTheme() {
  const picker = $('login-theme');
  const trigger = $('theme-trigger');
  const menu = $('theme-menu');
  const items = THEME_OPTIONS.map(([value, label]) => h('li', {
    role: 'option',
    tabindex: '-1',
    'data-value': value,
    'aria-selected': 'false',
    onclick: () => choose(value),
  }, h('span', { class: `theme-dot theme-dot-${value}`, 'aria-hidden': 'true' }),
    h('span', { text: label }),
    h('span', { class: 'theme-check', 'aria-hidden': 'true' })));
  menu.replaceChildren(...items);

  const sync = (value) => {
    $('theme-label').textContent = THEME_OPTIONS.find(([v]) => v === value)?.[1] ?? 'System';
    for (const item of items) item.setAttribute('aria-selected', String(item.dataset.value === value));
  };
  const open = () => {
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    (menu.querySelector('[aria-selected="true"]') ?? items[0]).focus();
  };
  const close = () => {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  };
  function choose(value) {
    localStorage.setItem(LOGIN_THEME_KEY, value);
    applyTheme(value);
    sync(value);
    close();
    trigger.focus();
  }

  trigger.addEventListener('click', () => (menu.hidden ? open() : close()));
  picker.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      close();
      trigger.focus();
      return;
    }
    if (menu.hidden) {
      if (event.target === trigger && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        open();
      }
      return;
    }
    const index = items.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(index + step + items.length) % items.length].focus();
    } else if ((event.key === 'Enter' || event.key === ' ') && index >= 0) {
      event.preventDefault();
      choose(items[index].dataset.value);
    }
  });
  document.addEventListener('click', (event) => {
    if (!picker.contains(event.target)) close();
  });

  const stored = localStorage.getItem(LOGIN_THEME_KEY) || 'system';
  applyTheme(stored);
  sync(stored);
}

// Runs after sign-in: a theme picked on the login page becomes the Mac's saved theme.
async function applyPendingLoginTheme() {
  const pending = localStorage.getItem(LOGIN_THEME_KEY);
  if (!pending) return;
  localStorage.removeItem(LOGIN_THEME_KEY);
  if (pending === state.theme) return;
  try {
    const { settings } = await post('/api/settings', {
      view: state.view,
      sortKey: state.sort.key,
      sortDir: state.sort.dir,
      showHidden: state.showHidden,
      theme: pending,
      groupBy: state.groupBy,
    });
    state.theme = settings.theme;
    applyTheme();
  } catch (error) {
    toast(error.message, true);
  }
}

// Segmented control: a row of options where the active one is highlighted. The chosen value lives in data-value.
function segmentedControl(options, current, className = 'seg') {
  const group = h('div', { class: className, role: 'radiogroup' });
  const select = (value) => {
    group.dataset.value = value;
    for (const button of group.querySelectorAll('button')) {
      button.setAttribute('aria-checked', String(button.dataset.value === value));
    }
  };
  for (const [value, label, swatch] of options) {
    group.append(h('button', {
      type: 'button',
      role: 'radio',
      'data-value': value,
      onclick: () => select(value),
    }, swatch ? h('span', { class: `swatch swatch-${value}`, 'aria-hidden': 'true' }) : null, h('span', { text: label })));
  }
  select(current);
  return group;
}

function prefSection(title, ...kids) {
  return h('section', { class: 'pref-section' }, h('h3', { class: 'pref-title', text: title }), ...kids);
}

function prefField(label, control) {
  return h('div', { class: 'pref-field' }, h('span', { class: 'pref-label', text: label }), control);
}

function openSettings() {
  const view = segmentedControl(
    [['list', 'List'], ['icons', 'Icons'], ['thumbnails', 'Thumbnails'], ['columns', 'Columns'], ['gallery', 'Gallery']],
    state.view);
  const sortKey = segmentedControl(
    [['name', 'Name'], ['modified', 'Date modified'], ['size', 'Size'], ['kind', 'Kind']],
    state.sort.key);
  const sortDir = segmentedControl([['1', 'Ascending'], ['-1', 'Descending']], String(state.sort.dir));
  const theme = segmentedControl(
    [['system', 'System', true], ['light', 'Light', true], ['dark', 'Dark', true]],
    state.theme, 'seg seg-cards');
  const groupBy = segmentedControl([['none', 'None'], ['kind', 'Kind'], ['date', 'Date modified']], state.groupBy);
  const hidden = h('input', { type: 'checkbox', id: 'set-hidden', checked: state.showHidden });
  const shareBox = h('div', { class: 'share-admin' });
  const body = h('div', { class: 'prefs' },
    prefSection('Appearance', prefField('Theme', theme)),
    prefSection('Browsing',
      prefField('Default view', view),
      prefField('Sort by', sortKey),
      prefField('Sort order', sortDir),
      prefField('Group by', groupBy)),
    prefSection('Files',
      h('label', { class: 'pref-toggle' },
        h('span', { class: 'pref-text' },
          h('strong', { text: 'Show hidden files' }),
          h('small', { class: 'muted', text: 'Dotfiles and system files' })),
        h('span', { class: 'switch' }, hidden, h('span', { class: 'switch-track', 'aria-hidden': 'true' })))),
    prefSection('Sharing', shareBox),
    h('p', { class: 'settings-note', text: 'Settings are saved on your Mac and apply on every device.' }));
  const dialog = openDialog({ title: 'Settings', body, okLabel: 'Save', wide: true });
  renderShareAdmin(shareBox);
  dialog.then(async (ok) => {
    if (!ok) return;
    try {
      const { settings } = await post('/api/settings', {
        view: view.dataset.value,
        sortKey: sortKey.dataset.value,
        sortDir: Number(sortDir.dataset.value),
        showHidden: hidden.checked,
        theme: theme.dataset.value,
        groupBy: groupBy.dataset.value,
      });
      state.view = settings.view;
      state.sort = { key: settings.sortKey, dir: settings.sortDir };
      state.showHidden = settings.showHidden;
      state.theme = settings.theme;
      state.groupBy = settings.groupBy;
      applyTheme();
      localStorage.setItem(VIEW_KEY, state.view);
      localStorage.setItem(HIDDEN_KEY, state.showHidden ? '1' : '0');
      syncHiddenButton();
      await load(state.path);
      toast('Settings saved');
    } catch (error) {
      toast(error.message, true);
    }
  });
}


/* ---------- share links ---------- */

const EXPIRY_OPTIONS = [
  ['1h', '1 hour', 60 * 60 * 1000],
  ['24h', '1 day', 24 * 60 * 60 * 1000],
  ['7d', '7 days', 7 * 24 * 60 * 60 * 1000],
  ['30d', '30 days', 30 * 24 * 60 * 60 * 1000],
  ['never', 'Never', null],
  ['custom', 'Pick a date…', null],
];

async function copyText(text, message = 'Link copied') {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    // navigator.clipboard is undefined on plain-HTTP LAN addresses, so fall back to a hidden textarea.
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    if (copied) toast(message);
    else toast('Could not copy. Select the text and copy it manually.', true);
  }
}

function openShareDialog(entry) {
  const access = h('select', { id: 'share-access' },
    h('option', { value: 'read', text: 'View only', selected: true }),
    entry.isDirectory ? h('option', { value: 'read_upload', text: 'View and upload' }) : null);
  const expiry = h('select', { id: 'share-expiry' },
    ...EXPIRY_OPTIONS.map(([value, label], index) => h('option', { value, text: label, selected: index === 1 })));
  const today = new Date().toISOString().slice(0, 10);
  const date = h('input', { type: 'date', id: 'share-date', min: today, hidden: true });
  expiry.addEventListener('change', () => {
    date.hidden = expiry.value !== 'custom';
  });
  const body = h('div', { class: 'settings-form' },
    h('label', {}, h('span', { text: 'Access' }), access),
    h('label', {}, h('span', { text: 'Link expires' }), expiry),
    date,
    h('p', { class: 'settings-note', text: 'Anyone with the link can open it, even without signing in to Folio. Revoke it in Settings at any time.' }));
  openDialog({ title: `Share “${entry.name}”`, body, okLabel: 'Create link' }).then(async (ok) => {
    if (!ok) return;
    const option = EXPIRY_OPTIONS.find(([value]) => value === expiry.value);
    let expiresAt = null;
    if (expiry.value === 'custom') expiresAt = date.value ? new Date(`${date.value}T23:59:59`).getTime() : NaN;
    else if (option[2]) expiresAt = Date.now() + option[2];
    if (expiresAt !== null && !(expiresAt > Date.now())) {
      toast('Pick a date in the future', true);
      return;
    }
    try {
      const { share } = await post('/api/shares', { path: entry.path, access: access.value, expiresAt });
      showShareLink(share.token);
    } catch (error) {
      toast(error.message, true);
    }
  });
}

function showShareLink(token) {
  const url = `${location.origin}/s/${token}`;
  const field = h('input', { type: 'text', readonly: true, value: url, id: 'share-url' });
  const copy = h('button', { type: 'button', class: 'btn', text: 'Copy link', onclick: () => copyText(url) });
  const body = h('div', { class: 'settings-form' }, field, copy,
    h('p', { class: 'settings-note', text: 'Anyone with this link can open it until it expires or you revoke it.' }));
  openDialog({ title: 'Share link ready', body, okLabel: 'Done', cancel: false });
}

// Lists the active share links inside Settings, with copy and revoke actions.
async function renderShareAdmin(box) {
  let data;
  try {
    data = await api('/api/shares');
  } catch (error) {
    box.replaceChildren(h('p', { class: 'settings-note', text: error.message }));
    return;
  }
  const rows = data.shares.map((share) => h('li', { class: 'share-row' },
    h('div', { class: 'share-row-text' },
      h('strong', { text: share.name }),
      h('span', { class: 'muted', text: `${share.access === 'read_upload' ? 'View and upload' : 'View only'} · ${share.expiresAt ? `Expires ${new Date(share.expiresAt).toLocaleString()}` : 'Never expires'}` })),
    h('button', { type: 'button', class: 'btn', text: 'Copy', onclick: () => copyText(`${location.origin}/s/${share.token}`) }),
    h('button', {
      type: 'button',
      class: 'btn danger',
      text: 'Revoke',
      onclick: async () => {
        try {
          await post('/api/shares/revoke', { token: share.token });
          renderShareAdmin(box);
        } catch (error) {
          toast(error.message, true);
        }
      },
    })));
  box.replaceChildren(
    h('span', { class: 'muted', text: 'Share links' }),
    rows.length ? h('ul', { class: 'share-list' }, ...rows) : h('p', { class: 'settings-note', text: 'No active share links.' }));
}

/* ---------- keyboard ---------- */

function onKeyDown(event) {
  if ($('app').hidden) return;
  if (menuNode) {
    if (event.key === 'Escape') closeMenu();
    return;
  }
  if (!$('dialog').hidden) {
    if (event.key === 'Escape') closeDialog(false);
    else if (event.key === 'Enter') closeDialog(true);
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f' && $('preview').hidden && !state.trashMode) {
    event.preventDefault();
    openSearch();
    return;
  }
  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return;
  const mediaFocused = target instanceof HTMLElement && Boolean(target.closest('video, audio'));
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key;

  if (!$('preview').hidden) {
    if (key === 'Escape' || (key === ' ' && !mediaFocused)) closePreview();
    else if (key === 'ArrowLeft') stepPreview(-1);
    else if (key === 'ArrowRight') stepPreview(1);
    else return;
    event.preventDefault();
    return;
  }

  if (mod && key.toLowerCase() === 'z' && !event.shiftKey) {
    event.preventDefault();
    undo();
    return;
  }

  // Folio Trash only has its own actions, so folder shortcuts such as paste or delete must not run there.
  if (state.trashMode) {
    if (key === 'r' || key === 'R') refresh();
    else if (key === 'Escape') navigate(state.path);
    else return;
    event.preventDefault();
    return;
  }

  const gridView = state.view === 'icons' || state.view === 'thumbnails';
  let handled = true;
  if (event.altKey && key === 'ArrowLeft') goBack();
  else if (event.altKey && key === 'ArrowRight') goForward();
  else if (mod && key === 'ArrowUp') goUp();
  else if (mod && key === 'ArrowDown') activateFocused();
  else if (mod && key.toLowerCase() === 'n' && event.shiftKey) createFolder();
  else if (key === '?') showShortcuts();
  else if (mod && key.toLowerCase() === 'c' && event.shiftKey) {
    const single = selectedEntries();
    if (single.length === 1) copyText(single[0].path, 'Path copied');
    else handled = false;
  }
  else if (mod && key === 'c') handled = clipboardKey('copy');
  else if (mod && key === 'x') handled = clipboardKey('cut');
  else if (mod && key === 'v') paste();
  else if (mod && key === 'a') selectAll();
  else if (mod && key === 'd') duplicatePaths(selectedPaths());
  else if ((mod && key === 'Backspace') || key === 'Delete') trashPaths(selectedPaths());
  else if (key === 'Backspace') goUp();
  else if (key === 'Enter') activateFocused();
  else if (key === ' ') previewFocused();
  else if (key === 'ArrowRight') (state.view === 'columns' ? activateFocused() : moveFocus(1));
  else if (key === 'ArrowLeft') (state.view === 'columns' ? goUp() : moveFocus(-1));
  else if (key === 'ArrowDown') moveFocus(gridView ? gridColumns() : 1);
  else if (key === 'ArrowUp') moveFocus(gridView ? -gridColumns() : -1);
  else if (key === 'Home') select(0);
  else if (key === 'End') select(visible().length - 1);
  else if (key === 'r' || key === 'R') refresh();
  else if (key === 'F2') {
    const single = selectedEntries();
    if (single.length === 1) renameEntry(single[0]);
    else handled = false;
  }
  else handled = false;
  if (handled) event.preventDefault();
}

/* ---------- dialogs and menus ---------- */

let dialogDone = null;
function openDialog({ title, body, okLabel = 'OK', danger = false, cancel = true, wide = false }) {
  if (dialogDone) dialogDone(false);
  $('dialog-title').textContent = title;
  $('dialog-body').replaceChildren(typeof body === 'string' ? h('p', { text: body }) : body);
  $('dialog-ok').textContent = okLabel;
  $('dialog-ok').classList.toggle('danger', danger);
  $('dialog-cancel').hidden = !cancel;
  $('dialog').querySelector('.dialog-card').classList.toggle('wide', wide);
  $('dialog').hidden = false;
  $('dialog-ok').focus();
  return new Promise((resolve) => {
    dialogDone = resolve;
  });
}

function closeDialog(ok) {
  if ($('dialog').hidden) return;
  $('dialog').hidden = true;
  const done = dialogDone;
  dialogDone = null;
  done?.(ok);
}

let menuNode = null;
function closeMenu() {
  menuNode?.remove();
  menuNode = null;
}

// items: { label, icon?, run, disabled?, danger? }, { label, icon?, children: [items] } or { separator: true }
function showMenu(x, y, items) {
  closeMenu();
  const menuItem = (item) => {
    if (item.children) {
      return h('div', { class: 'ctx-item ctx-parent', role: 'menuitem', tabindex: 0, 'aria-haspopup': 'menu', 'aria-disabled': item.disabled ? 'true' : null },
        item.icon ? iconNode(item.icon) : null,
        h('span', { text: item.label }),
        h('span', { class: 'ctx-caret', 'aria-hidden': 'true', text: '▸' }),
        h('div', { class: 'ctx-sub', role: 'menu' }, ...item.children.map(menuItem)));
    }
    return h('button', {
      type: 'button',
      role: 'menuitem',
      class: `ctx-item${item.danger ? ' danger' : ''}`,
      disabled: item.disabled,
      onclick: () => {
        closeMenu();
        item.run();
      },
    }, item.icon ? iconNode(item.icon) : null, h('span', { text: item.label }));
  };
  const menu = h('div', { class: 'ctx-menu', role: 'menu' }, ...items.map((item) => (item.separator
    ? h('div', { class: 'ctx-sep', role: 'separator' })
    : menuItem(item))));
  document.body.append(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
  // Open submenus to the left when there is no room on the right.
  if (rect.left + rect.width * 2 > window.innerWidth) menu.classList.add('flip-sub');
  menuNode = menu;
}

/* ---------- actions ---------- */

function selectedEntries() {
  return [...state.selected].map((path) => state.known.get(path)).filter(Boolean);
}

function selectedPaths() {
  return [...state.selected];
}

function openEntry(entry) {
  if (entry.isDirectory) navigate(entry.path);
  else openPreview(entry);
}

function downloadEntries(entries) {
  entries.forEach((entry, index) => setTimeout(() => {
    const link = h('a', {
      href: entry.isDirectory ? `/api/zip?path=${enc(entry.path)}` : `/api/file?path=${enc(entry.path)}&download=1`,
      download: '',
    });
    document.body.append(link);
    link.click();
    link.remove();
  }, index * 350));
}

function clipboardKey(op) {
  const paths = selectedPaths();
  if (!paths.length) return false;
  if (op === 'cut' && paths.some((path) => state.roots.some((root) => root.path === path))) {
    toast('Shared folders cannot be moved from the browser.', true);
    return true;
  }
  state.clipboard = { op, paths };
  markFocus();
  toast(`${paths.length} item${paths.length === 1 ? '' : 's'} ${op === 'copy' ? 'copied' : 'cut'}. Paste with ⌘V.`);
  return true;
}

async function paste(dir = state.path) {
  const clip = state.clipboard;
  if (!clip) {
    toast('Nothing to paste. Copy or cut items first.', true);
    return true;
  }
  if (!dir) {
    toast('Open a folder to paste into.', true);
    return true;
  }
  try {
    const body = await post('/api/transfer', { op: clip.op, sources: clip.paths, dest: dir });
    if (clip.op === 'cut') state.clipboard = null;
    toast(`${clip.op === 'cut' ? 'Moved' : 'Copied'} ${body.count} item${body.count === 1 ? '' : 's'}`);
    refresh();
  } catch (error) {
    toast(error.message, true);
  }
  return true;
}

async function trashPaths(paths) {
  if (!paths.length) return;
  const names = paths.map((path) => state.known.get(path)?.name ?? baseName(path));
  const list = h('ul', { class: 'dialog-list' },
    ...names.slice(0, 6).map((name) => h('li', { text: name })),
    names.length > 6 ? h('li', { class: 'muted', text: `and ${names.length - 6} more` }) : null);
  const body = h('div', {}, list, h('p', { class: 'muted', text: 'They will move to Folio Trash. Restore them from the Trash button in this view.' }));
  const ok = await openDialog({
    title: 'Move to Folio Trash?',
    body,
    okLabel: 'Move to Folio Trash',
    danger: true,
  });
  if (!ok) return;
  try {
    await post('/api/trash', { paths });
    if (state.clipboard?.paths.some((path) => paths.includes(path))) state.clipboard = null;
    toast(`Moved ${paths.length} item${paths.length === 1 ? '' : 's'} to Folio Trash`);
    refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function showInfo(entry) {
  try {
    const info = await api(`/api/info?path=${enc(entry.path)}`);
    const rows = [
      ['Name', info.name],
      ['Kind', KIND_LABEL[info.kind] ?? info.kind],
      ['Size', info.isDirectory ? `${info.itemCount ?? 0} items` : formatBytes(info.size)],
      ['Extension', info.extension || '—'],
      ['Permissions', info.permissions],
      ['Path', info.path],
      ['Created', formatDate(info.createdMs)],
      ['Modified', formatDate(info.modifiedMs)],
      ['Accessed', formatDate(info.accessedMs)],
      info.linkTarget ? ['Link target', info.linkTarget] : null,
    ].filter(Boolean);
    const list = h('dl', { class: 'info-list' }, ...rows.flatMap(([label, value]) => [
      h('dt', { text: label }),
      h('dd', { text: String(value) }),
    ]));
    await openDialog({ title: info.name, body: list, okLabel: 'Done', cancel: false });
  } catch (error) {
    toast(error.message, true);
  }
}

// Files that failed in the last upload, kept so "Retry failed" can send them again to the same folder.
let failedUploads = { dir: null, items: [] };

async function startUpload(items, dir) {
  if (state.trashMode) return;
  if (!items.length) return;
  if (!dir) {
    toast('Open a folder before uploading.', true);
    return;
  }
  const count = items.length;
  $('upload-panel').hidden = false;
  $('upload-close').hidden = true;
  $('upload-retry').hidden = true;
  $('upload-title').textContent = `Uploading ${count} item${count === 1 ? '' : 's'}…`;
  $('upload-fill').style.width = '0%';
  $('upload-detail').textContent = '';
  const { failed } = await uploadFiles(dir, items, ({ sent, total, finished }) => {
    $('upload-fill').style.width = `${total ? Math.round((sent / total) * 100) : 100}%`;
    $('upload-detail').textContent = `${finished} of ${count} done · ${formatBytes(sent)} of ${formatBytes(total)}`;
  });
  if (failed.some((item) => item.status === 401)) {
    $('upload-panel').hidden = true;
    showLogin('Your session ended. Sign in again.');
    return;
  }
  failedUploads = { dir, items: failed.map((item) => item.item) };
  $('upload-title').textContent = failed.length ? `${failed.length} of ${count} failed` : 'Upload complete';
  $('upload-detail').textContent = failed.length
    ? failed.slice(0, 5).map((item) => `${item.name}: ${item.message}`).join(' · ')
    : `${count} item${count === 1 ? '' : 's'} added.`;
  $('upload-retry').hidden = !failed.length;
  $('upload-close').hidden = false;
  refresh();
  if (!failed.length) setTimeout(() => {
    $('upload-panel').hidden = true;
  }, 4000);
}

/* ---------- bookmarks ---------- */

// Selects the name without its extension so typing replaces only the base name.
async function renameEntry(entry) {
  const dot = entry.isDirectory ? -1 : entry.name.lastIndexOf('.');
  const input = h('input', { type: 'text', class: 'dialog-input', value: entry.name, 'aria-label': 'New name', autocomplete: 'off', maxlength: '255' });
  const confirmed = openDialog({ title: 'Rename', body: input, okLabel: 'Rename' });
  input.focus();
  input.setSelectionRange(0, dot > 0 ? dot : input.value.length);
  if (!(await confirmed)) return;
  const name = input.value.trim();
  if (!name || name === entry.name) return;
  try {
    await post('/api/rename', { path: entry.path, name });
    toast(`Renamed to “${name}”`);
    load(state.path, name);
  } catch (error) {
    toast(error.message, true);
  }
}

async function duplicatePaths(paths) {
  if (!paths.length) return;
  try {
    await post('/api/duplicate', { paths });
    toast(paths.length > 1 ? `Duplicated ${paths.length} items` : 'Duplicated');
    refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

const SHORTCUTS = [
  ['?', 'Show this list'],
  ['Cmd/Ctrl + F', 'Search this folder'],
  ['Cmd/Ctrl + Shift + N', 'New folder'],
  ['Cmd/Ctrl + C / X / V', 'Copy, cut and paste'],
  ['Cmd/Ctrl + Shift + C', 'Copy path of the selected item'],
  ['Cmd/Ctrl + D', 'Duplicate'],
  ['Cmd/Ctrl + A', 'Select all'],
  ['Cmd/Ctrl + Z', 'Undo'],
  ['Cmd/Ctrl + Backspace or Delete', 'Move to Trash'],
  ['F2', 'Rename'],
  ['Enter / Space', 'Open / preview'],
  ['Alt + Left / Right', 'Back / forward'],
  ['Cmd/Ctrl + Up', 'Go up a folder'],
  ['R', 'Refresh'],
];

function showShortcuts() {
  const rows = SHORTCUTS.map(([keys, action]) => h('tr', {}, h('td', { text: keys }), h('td', { text: action })));
  openDialog({
    title: 'Keyboard shortcuts',
    body: h('table', { class: 'shortcut-table' }, h('tbody', {}, ...rows)),
    okLabel: 'Close',
    cancel: false,
  });
}

async function zipPaths(paths) {
  if (!paths.length) return;
  try {
    const result = await post('/api/archive', { paths });
    toast(`Created “${result.name}”`);
    refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function extractEntry(entry) {
  try {
    const result = await post('/api/extract', { path: entry.path });
    toast(`Extracted to “${result.name}”`);
    refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

// {name} = name without extension, {ext} = extension without dot, {n} = 1-based position.
function expandRenamePattern(pattern, entry, index) {
  const dot = entry.isDirectory ? -1 : entry.name.lastIndexOf('.');
  const base = dot > 0 ? entry.name.slice(0, dot) : entry.name;
  const ext = dot > 0 ? entry.name.slice(dot + 1) : '';
  return pattern.replaceAll('{name}', base).replaceAll('{ext}', ext).replaceAll('{n}', String(index + 1)).trim();
}

// Rejects names that collide with each other or with any existing sibling, so the sequential renames never fail midway.
function planBulkRename(entries, pattern) {
  if (!pattern.trim()) return { error: 'Enter a pattern' };
  const existing = new Set(state.entries.map((entry) => entry.name));
  const plan = [];
  const seen = new Set();
  for (const [index, entry] of entries.entries()) {
    const name = expandRenamePattern(pattern, entry, index);
    if (!name || name === '.' || name === '..' || /[/\\]/.test(name)) return { error: `“${name}” is not a valid name` };
    if (name === entry.name) continue;
    if (seen.has(name)) return { error: `More than one item would be named “${name}”` };
    if (existing.has(name)) return { error: `“${name}” already exists in this folder` };
    seen.add(name);
    plan.push({ entry, name });
  }
  return { plan };
}

async function bulkRename(entries) {
  const input = h('input', { type: 'text', class: 'dialog-input', value: '{name} {n}', 'aria-label': 'Rename pattern', autocomplete: 'off', maxlength: '255' });
  const message = h('p', { class: 'dialog-hint', role: 'status' });
  const preview = h('ul', { class: 'bulk-preview' });
  const body = h('div', {},
    h('p', { class: 'dialog-hint', text: '{name} is the name without extension, {ext} the extension and {n} the position (starting at 1).' }),
    input,
    message,
    preview);
  const update = () => {
    const result = planBulkRename(entries, input.value);
    message.textContent = result.error ?? `${result.plan.length} of ${entries.length} will be renamed`;
    preview.replaceChildren(...entries.slice(0, 50).map((entry, index) => h('li', { text: `${entry.name} → ${expandRenamePattern(input.value, entry, index)}` })));
    $('dialog-ok').disabled = Boolean(result.error);
  };
  input.addEventListener('input', update);
  const confirmed = openDialog({ title: `Rename ${entries.length} items`, body, okLabel: 'Rename all' });
  update();
  input.focus();
  const ok = await confirmed;
  $('dialog-ok').disabled = false;
  if (!ok) return;
  const { plan, error } = planBulkRename(entries, input.value);
  if (error) return toast(error, true);
  let done = 0;
  try {
    for (const { entry, name } of plan) {
      await post('/api/rename', { path: entry.path, name });
      done += 1;
    }
    toast(`Renamed ${done} items`);
  } catch (error) {
    toast(`Renamed ${done} of ${plan.length}. ${error.message}`, true);
  } finally {
    refresh();
  }
}

async function undo() {
  try {
    await post('/api/undo', {});
    toast('Undone');
    refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function openTrash() {
  state.trashMode = true;
  state.trashSelected = new Set();
  state.selected = new Set();
  closeSearch();
  setStatus('Loading…');
  loadTrash();
}

async function loadTrash() {
  try {
    const body = await api('/api/trash');
    if (!state.trashMode) return;
    state.trashItems = body.items;
    state.trashSelected = new Set([...state.trashSelected].filter((id) => body.items.some((item) => item.id === id)));
    renderAll();
  } catch (error) {
    if (state.trashMode) setStatus(error.message, true);
  }
}

function toggleTrashItem(id) {
  if (state.trashSelected.has(id)) state.trashSelected.delete(id);
  else state.trashSelected.add(id);
  renderAll();
}

function renderTrash() {
  const view = $('view');
  const items = state.trashItems;
  if (!items.length) {
    view.replaceChildren();
    setStatus('Folio Trash is empty. Items you delete from the web view wait here.');
    return;
  }
  setStatus('');
  const selected = state.trashSelected;
  const count = selected.size;
  const bar = h('div', { class: 'trash-bar' },
    h('p', { class: 'muted', text: 'Restore puts items back where they were. Delete forever cannot be undone.' }),
    h('div', { class: 'trash-actions' },
      h('button', { type: 'button', class: 'btn', text: 'Restore', disabled: count === 0, onclick: () => restoreTrash([...selected]) }),
      h('button', { type: 'button', class: 'btn danger', text: 'Delete forever', disabled: count === 0, onclick: () => purgeTrash([...selected]) }),
      h('button', { type: 'button', class: 'btn danger', text: 'Empty Trash', onclick: () => purgeTrash(null) }),
    ),
  );
  const rows = items.map((item) => {
    const isSelected = selected.has(item.id);
    return h('li', {
      class: `trash-row${isSelected ? ' selected' : ''}`,
      role: 'option',
      'aria-selected': String(isSelected),
      title: item.originalPath,
      onclick: () => toggleTrashItem(item.id),
    },
      iconNode(item.isDirectory ? 'folder' : 'file'),
      h('span', { class: 'trash-meta' },
        h('span', { class: 'trash-name', text: item.name }),
        h('span', { class: 'trash-origin muted', text: `From ${parentOf(item.originalPath) ?? item.originalPath}` }),
      ),
      h('span', { class: 'trash-date muted', text: formatDate(item.deletedMs) }),
    );
  });
  view.replaceChildren(bar, h('ul', { class: 'trash-list', role: 'listbox', 'aria-multiselectable': 'true', 'aria-label': 'Folio Trash items' }, ...rows));
}

async function restoreTrash(ids) {
  if (!ids.length) return;
  try {
    const body = await post('/api/trash/restore', { ids });
    if (body.failed.length) {
      toast(`Restored ${body.count}. ${body.failed[0].name}: ${body.failed[0].error}`, true);
    } else {
      toast(`Restored ${body.count} item${body.count === 1 ? '' : 's'}`);
    }
  } catch (error) {
    toast(error.message, true);
  }
  state.trashSelected = new Set();
  loadTrash();
}

async function purgeTrash(ids) {
  const count = ids ? ids.length : state.trashItems.length;
  if (!count) return;
  const ok = await openDialog({
    title: ids ? 'Delete forever?' : 'Empty Folio Trash?',
    body: h('p', { class: 'muted', text: `${count} item${count === 1 ? '' : 's'} will be deleted permanently. This cannot be undone.` }),
    okLabel: ids ? 'Delete forever' : 'Empty Trash',
    danger: true,
  });
  if (!ok) return;
  try {
    const body = await post('/api/trash/delete', ids ? { ids } : { all: true });
    toast(`Deleted ${body.count} item${body.count === 1 ? '' : 's'} permanently`);
  } catch (error) {
    toast(error.message, true);
  }
  state.trashSelected = new Set();
  loadTrash();
}

// Opens a folder browser in a dialog. Resolves with the chosen folder path, or null if cancelled.
async function pickFolder(title, okLabel) {
  let current = state.path;
  const message = h('p', { class: 'picker-error' });
  const location = h('p', { class: 'picker-path muted' });
  const list = h('ul', { class: 'picker-list', 'aria-label': 'Folders' });
  const upButton = h('button', { type: 'button', class: 'btn', text: 'Up' });
  const go = async (dir) => {
    try {
      const body = await api(`/api/list?path=${enc(dir)}`);
      current = body.path;
      const folders = body.entries.filter((entry) => entry.isDirectory);
      const parent = parentOf(current);
      upButton.disabled = !parent;
      upButton.onclick = () => go(parent);
      location.textContent = current;
      message.textContent = '';
      list.replaceChildren(...(folders.length
        ? folders.map((folder) => h('li', {},
          h('button', { type: 'button', class: 'picker-item', onclick: () => go(folder.path) }, iconNode('folder'), h('span', { text: folder.name }))))
        : [h('li', { class: 'muted', text: 'No folders here' })]));
    } catch (error) {
      message.textContent = error.message;
    }
  };
  const picker = h('div', { class: 'picker' },
    h('div', { class: 'picker-nav' }, upButton, location),
    list,
    message,
  );
  const confirmed = openDialog({ title, body: picker, okLabel });
  await go(current);
  return (await confirmed) ? current : null;
}

// Move to / Copy to: pick a destination folder, then transfer the given paths there.
async function transferTo(op, paths) {
  if (!paths.length) return;
  const dest = await pickFolder(op === 'cut' ? 'Move to…' : 'Copy to…', op === 'cut' ? 'Move here' : 'Copy here');
  if (dest) await transferToPath(op, paths, dest);
}

async function transferToPath(op, paths, dest) {
  try {
    const body = await post('/api/transfer', { op, sources: paths, dest });
    if (op === 'cut' && state.clipboard?.paths.some((path) => paths.includes(path))) state.clipboard = null;
    toast(`${op === 'cut' ? 'Moved' : 'Copied'} ${body.count} item${body.count === 1 ? '' : 's'}`);
    refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function createTextFile() {
  if (!state.path || state.trashMode) return;
  const input = h('input', { type: 'text', class: 'dialog-input', value: 'Untitled.txt', 'aria-label': 'File name', autocomplete: 'off', maxlength: '255' });
  const confirmed = openDialog({ title: 'New text file', body: input, okLabel: 'Create' });
  input.focus();
  input.select();
  if (!(await confirmed)) return;
  const name = input.value.trim();
  if (!name) return toast('Enter a file name', true);
  try {
    await post('/api/create-file', { dir: state.path, name });
    toast(`Created “${name}”`);
    load(state.path, name);
  } catch (error) {
    toast(error.message, true);
  }
}

async function createFolder() {
  if (!state.path) return;
  const input = h('input', { type: 'text', class: 'dialog-input', value: 'New folder', 'aria-label': 'Folder name', autocomplete: 'off', maxlength: '255' });
  const confirmed = openDialog({ title: 'New folder', body: input, okLabel: 'Create' });
  input.focus();
  input.select();
  if (!(await confirmed)) return;
  const name = input.value.trim();
  if (!name) return toast('Enter a folder name', true);
  try {
    await post('/api/mkdir', { dir: state.path, name });
    toast(`Created “${name}”`);
    load(state.path, name);
  } catch (error) {
    toast(error.message, true);
  }
}

// Bookmarks live on the Mac so every signed-in browser sees the same list.
async function loadBookmarks() {
  try {
    state.bookmarks = (await api('/api/bookmarks')).bookmarks;
    // Bookmarks saved in this browser before they moved to the Mac are uploaded once.
    const legacy = readLegacyBookmarks();
    if (!state.bookmarks.length && legacy.length) {
      await saveBookmarks(legacy);
      localStorage.removeItem(LEGACY_BOOKMARK_KEY);
    }
  } catch (error) {
    toast(error.message, true);
  }
  renderBookmarks();
}

function readLegacyBookmarks() {
  try {
    const list = JSON.parse(localStorage.getItem(LEGACY_BOOKMARK_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Shows the change straight away and rolls it back if the Mac rejects it.
async function saveBookmarks(list) {
  const previous = state.bookmarks;
  state.bookmarks = list;
  renderBookmarks();
  try {
    const body = await api('/api/bookmarks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Folio-Request': '1' },
      body: JSON.stringify({ bookmarks: list }),
    });
    state.bookmarks = body.bookmarks;
  } catch (error) {
    state.bookmarks = previous;
    toast(error.message, true);
  }
  renderBookmarks();
}

function addBookmarks(folders) {
  const list = [...state.bookmarks];
  let added = 0;
  for (const folder of folders) {
    if (state.places.some((place) => place.path === folder.path)) continue;
    if (list.some((bookmark) => bookmark.path === folder.path)) continue;
    list.push({ path: folder.path, name: folder.name });
    added += 1;
  }
  if (added) saveBookmarks(list);
  toast(added ? `Bookmarked ${added} folder${added === 1 ? '' : 's'}` : 'Already bookmarked');
}

// Default places are always listed and cannot be removed; saved bookmarks follow them.
function buildBookmarkNodes(saved) {
  const locked = state.places.map((place) => h('li', { class: 'bookmark locked', title: place.path },
    h('button', { type: 'button', class: 'bookmark-open', onclick: () => navigate(place.path) },
      iconNode('folder'), h('span', { class: 'label', text: place.name }))));
  const custom = saved.map((bookmark) => {
    const remove = h('button', {
      type: 'button',
      class: 'bookmark-remove',
      text: '×',
      title: 'Remove bookmark',
      'aria-label': `Remove bookmark ${bookmark.name}`,
      onclick: () => saveBookmarks(state.bookmarks.filter((item) => item.path !== bookmark.path)),
    });
    remove.innerHTML = svg(ICON_PATHS.close);
    return h('li', { class: 'bookmark', title: bookmark.path },
      h('button', { type: 'button', class: 'bookmark-open', onclick: () => navigate(bookmark.path) },
        iconNode('folder'), h('span', { class: 'label', text: bookmark.name })),
      remove);
  });
  return [...locked, ...custom];
}

// The sidebar and the phone/tablet dropdown each need their own nodes, so the list is built twice.
function renderBookmarks() {
  const saved = state.bookmarks;
  $('bookmark-hint').hidden = saved.length > 0;
  $('bookmarks').replaceChildren(...buildBookmarkNodes(saved));
  $('bookmarks-menu').replaceChildren(...buildBookmarkNodes(saved));
}

// Recent items are kept on the Mac, like bookmarks, so every signed-in device shows the same list.
async function loadRecent() {
  try {
    state.recent = (await api('/api/recent')).recent;
  } catch (error) {
    toast(error.message, true);
  }
  renderRecent();
}

async function recordRecent(path) {
  try {
    state.recent = (await post('/api/recent', { path })).recent;
    renderRecent();
  } catch {
    // Recording is best-effort and should never interrupt browsing.
  }
}

async function clearRecent() {
  try {
    state.recent = (await post('/api/recent/clear', {})).recent;
    renderRecent();
  } catch (error) {
    toast(error.message, true);
  }
}

function renderRecent() {
  const build = () => state.recent.map((item) => h('li', { class: 'bookmark', title: item.path },
    h('button', {
      type: 'button',
      class: 'bookmark-open',
      onclick: () => (item.isDirectory ? navigate(item.path) : navigate(parentOf(item.path), item.name)),
    }, iconNode(item.isDirectory ? 'folder' : 'file'), h('span', { class: 'label', text: item.name }))));
  $('recent-hint').hidden = state.recent.length > 0;
  $('recent').replaceChildren(...build());
  $('recent-menu').replaceChildren(...build());
  document.querySelectorAll('[data-clear-recent]').forEach((button) => { button.hidden = state.recent.length === 0; });
}


function toggleBookmarks(open = $('bm-panel').hidden) {
  $('bm-panel').hidden = !open;
  $('btn-bookmarks').setAttribute('aria-expanded', String(open));
}

const SIDEBAR_WIDTH_KEY = 'folio.remote.sidebarWidth';
const clampSidebar = (px) => Math.round(Math.min(360, Math.max(150, px)));

function setSidebarWidth(px) {
  document.documentElement.style.setProperty('--sidebar-width', `${clampSidebar(px)}px`);
}

function initSidebarResize() {
  const saved = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
  if (saved) setSidebarWidth(saved);
  const handle = $('sidebar-resizer');
  const sidebar = $('sidebar');
  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const left = sidebar.getBoundingClientRect().left;
    handle.setPointerCapture(event.pointerId);
    handle.classList.add('dragging');
    const move = (moveEvent) => setSidebarWidth(moveEvent.clientX - left);
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.classList.remove('dragging');
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(Math.round(sidebar.getBoundingClientRect().width)));
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  });
}


/* ---------- drag and drop ---------- */

function hasType(event, type) {
  return Array.from(event.dataTransfer?.types ?? []).includes(type);
}

function onDragStart(event) {
  const node = event.target.closest?.('[data-folder]');
  if (!node) return;
  const paths = state.selected.has(node.dataset.path) ? selectedPaths() : [node.dataset.path];
  const items = paths.map((path) => {
    const known = state.known.get(path);
    return { path, name: known?.name ?? baseName(path), isDirectory: known?.isDirectory === true };
  });
  event.dataTransfer.setData(DRAG_MIME, JSON.stringify(items));
  event.dataTransfer.effectAllowed = 'copyMove';
}

// Dragging selected items onto a folder moves them; holding Option copies them.
function bindFolderDrops() {
  const view = $('view');
  const clearViewTargets = () => view.querySelectorAll('.drop-target').forEach((node) => node.classList.remove('drop-target'));
  const draggedItems = (event) => {
    try {
      return JSON.parse(event.dataTransfer.getData(DRAG_MIME));
    } catch {
      return [];
    }
  };
  view.addEventListener('dragover', (event) => {
    if (!hasType(event, DRAG_MIME)) return;
    const folder = event.target.closest?.('[data-folder]');
    clearViewTargets();
    if (!folder) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = event.altKey ? 'copy' : 'move';
    folder.classList.add('drop-target');
  });
  view.addEventListener('dragleave', (event) => {
    if (!view.contains(event.relatedTarget)) clearViewTargets();
  });
  view.addEventListener('dragend', clearViewTargets);
  view.addEventListener('drop', async (event) => {
    if (!hasType(event, DRAG_MIME)) return;
    clearViewTargets();
    const folder = event.target.closest?.('[data-folder]');
    if (!folder) return;
    event.preventDefault();
    const dest = folder.dataset.path;
    const sources = draggedItems(event).map((item) => item.path).filter((path) => path !== dest);
    if (!sources.length) return;
    const op = event.altKey ? 'copy' : 'cut';
    if (op === 'cut' && sources.some((path) => state.roots.some((root) => root.path === path))) {
      toast('Shared folders cannot be moved from the browser.', true);
      return;
    }
    try {
      const body = await post('/api/transfer', { op, sources, dest });
      if (op === 'cut' && state.clipboard?.paths.some((path) => sources.includes(path))) state.clipboard = null;
      state.selected = new Set();
      toast(`${op === 'cut' ? 'Moved' : 'Copied'} ${body.count} item${body.count === 1 ? '' : 's'}`);
      refresh();
    } catch (error) {
      toast(error.message, true);
    }
  });
}

// Mouse drag from empty space draws a rubber band that selects the items it touches.
function bindMarquee() {
  const view = $('view');
  view.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.pointerType !== 'mouse') return;
    if (event.target.closest?.('[data-path], button, input, a, .ctx-menu')) return;
    const start = { x: event.clientX, y: event.clientY };
    const base = event.metaKey || event.ctrlKey || event.shiftKey ? new Set(state.selected) : new Set();
    let box = null;
    const move = (moveEvent) => {
      if (!box) {
        if (Math.hypot(moveEvent.clientX - start.x, moveEvent.clientY - start.y) < 5) return;
        box = h('div', { class: 'marquee' });
        document.body.append(box);
        document.body.classList.add('marquee-active');
      }
      const left = Math.min(start.x, moveEvent.clientX);
      const top = Math.min(start.y, moveEvent.clientY);
      const right = Math.max(start.x, moveEvent.clientX);
      const bottom = Math.max(start.y, moveEvent.clientY);
      Object.assign(box.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
      const hit = new Set(base);
      view.querySelectorAll('[data-path]').forEach((node) => {
        const rect = node.getBoundingClientRect();
        if (rect.left < right && rect.right > left && rect.top < bottom && rect.bottom > top) hit.add(node.dataset.path);
      });
      state.selected = hit;
      markFocus();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      box?.remove();
      document.body.classList.remove('marquee-active');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}

function setupDrops() {
  let depth = 0;
  let hovered = null;
  const overlay = $('drop-overlay');
  const clearHover = () => {
    hovered?.classList.remove('drop-target');
    hovered = null;
  };
  const endFileDrag = () => {
    depth = 0;
    overlay.hidden = true;
    clearHover();
  };

  window.addEventListener('dragenter', (event) => {
    if (!hasType(event, 'Files') || $('app').hidden) return;
    depth += 1;
    $('drop-title').textContent = state.path ? 'Drop to upload' : 'Open a folder to upload';
    overlay.hidden = false;
  });
  window.addEventListener('dragleave', (event) => {
    if (!hasType(event, 'Files')) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) endFileDrag();
  });
  window.addEventListener('dragover', (event) => {
    if (!hasType(event, 'Files')) return;
    event.preventDefault();
    const folder = event.target instanceof Element ? event.target.closest('#view [data-folder]') : null;
    if (folder !== hovered) {
      clearHover();
      folder?.classList.add('drop-target');
      hovered = folder;
    }
  });
  window.addEventListener('drop', (event) => {
    if (!hasType(event, 'Files')) return;
    event.preventDefault();
    const folder = event.target instanceof Element ? event.target.closest('#view [data-folder]') : null;
    const dir = folder?.dataset.path ?? state.path;
    endFileDrag();
    if (!dir) {
      toast('Open a folder before uploading.', true);
      return;
    }
    filesFromDrop(event.dataTransfer).then((items) => startUpload(items, dir));
  });

  const sidebar = $('sidebar');
  sidebar.addEventListener('dragover', (event) => {
    if (!hasType(event, DRAG_MIME)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    sidebar.classList.add('drop-target');
  });
  sidebar.addEventListener('dragleave', (event) => {
    if (!sidebar.contains(event.relatedTarget)) sidebar.classList.remove('drop-target');
  });
  sidebar.addEventListener('drop', (event) => {
    if (!hasType(event, DRAG_MIME)) return;
    event.preventDefault();
    sidebar.classList.remove('drop-target');
    let items = [];
    try {
      items = JSON.parse(event.dataTransfer.getData(DRAG_MIME));
    } catch {
      items = [];
    }
    const folders = items.filter((item) => item.isDirectory);
    if (folders.length) addBookmarks(folders);
    else toast('Only folders can be bookmarked.', true);
  });
}

/* ---------- context menu ---------- */

function onContextMenu(event) {
  event.preventDefault();
  const node = event.target.closest?.('[data-path]');
  if (!node) {
    showMenu(event.clientX, event.clientY, [
      { label: 'New folder', icon: 'newFolder', disabled: !state.path || state.trashMode, run: createFolder },
      { label: 'New text file', icon: 'file', disabled: !state.path || state.trashMode, run: createTextFile },
      { label: 'Paste', icon: 'paste', disabled: !state.clipboard || !state.path || state.trashMode, run: () => paste() },
      { separator: true },
      { label: 'Upload files…', icon: 'upload', disabled: !state.path || state.trashMode, run: () => $('file-input').click() },
      { label: 'Upload folder…', icon: 'folder', disabled: !state.path || state.trashMode, run: () => $('folder-input').click() },
    ]);
    return;
  }
  const path = node.dataset.path;
  if (!state.selected.has(path)) {
    state.selected = new Set([path]);
    const index = visible().findIndex((entry) => entry.path === path);
    if (index >= 0) state.focus = index;
    markFocus();
  }
  const entries = selectedEntries();
  const single = entries.length === 1 ? entries[0] : null;
  const folderTarget = single?.isDirectory ? single.path : state.path;
  const items = [];
  if (single) items.push({ label: single.isDirectory ? 'Open' : 'Preview', run: () => openEntry(single) });
  items.push({ label: entries.length > 1 ? `Download ${entries.length} items` : 'Download', icon: 'download', run: () => downloadEntries(entries) });
  items.push({ separator: true });
  items.push({ label: 'Copy', icon: 'copy', run: () => clipboardKey('copy') });
  items.push({ label: 'Cut', icon: 'cut', run: () => clipboardKey('cut') });
  items.push({ label: 'Paste', icon: 'paste', disabled: !state.clipboard || !folderTarget, run: () => paste(folderTarget) });
  items.push({ label: entries.length > 1 ? `Duplicate ${entries.length} items` : 'Duplicate', icon: 'duplicate', run: () => duplicatePaths(selectedPaths()) });
  items.push({ label: 'Move to…', icon: 'cut', disabled: state.trashMode, run: () => transferTo('cut', selectedPaths()) });
  items.push({ label: 'Copy to…', icon: 'copy', disabled: state.trashMode, run: () => transferTo('copy', selectedPaths()) });
  const otherTabs = state.tabs.items
    .map((tab, index) => ({ tab, index }))
    .filter(({ tab, index }) => index !== state.tabs.active && tab.path);
  if (otherTabs.length) {
    const tabMenu = (op, label, icon) => ({
      label,
      icon,
      disabled: state.trashMode || !selectedPaths().length,
      children: otherTabs.map(({ tab }) => ({
        label: tabLabel(tab),
        run: () => transferToPath(op, selectedPaths(), tab.path),
      })),
    });
    items.push(tabMenu('cut', 'Move to tab', 'cut'));
    items.push(tabMenu('copy', 'Copy to tab', 'copy'));
  }
  if (single) {
    items.push({ separator: true });
    items.push({ label: 'Rename', icon: 'edit', run: () => renameEntry(single) });
    items.push({ label: 'Info', icon: 'info', run: () => showInfo(single) });
    items.push({ label: 'Share link', icon: 'link', disabled: state.trashMode, run: () => openShareDialog(single) });
    items.push({ label: 'Copy path', icon: 'copy', run: () => copyText(single.path, 'Path copied') });
  }
  if (!state.trashMode) {
    items.push({ separator: true });
    items.push({ label: entries.length > 1 ? `Zip ${entries.length} items` : 'Zip', icon: 'archive', run: () => zipPaths(selectedPaths()) });
    if (entries.length > 1) items.push({ label: `Rename ${entries.length} items…`, icon: 'edit', run: () => bulkRename(entries) });
    if (single && !single.isDirectory && /\.zip$/i.test(single.name)) items.push({ label: 'Extract here', icon: 'archive', run: () => extractEntry(single) });
  }
  const folders = entries.filter((entry) => entry.isDirectory);
  if (folders.length) {
    items.push({ separator: true });
    items.push({ label: folders.length > 1 ? `Add ${folders.length} folders to bookmarks` : 'Add to bookmarks', icon: 'bookmark', run: () => addBookmarks(folders) });
  }
  items.push({ separator: true });
  items.push({ label: 'Move to Trash', icon: 'trash', danger: true, run: () => trashPaths(selectedPaths()) });
  showMenu(event.clientX, event.clientY, items);
}

/* ---------- wiring ---------- */

// Touch screens have no right-click, so a long press on an item opens the same menu.
let longPressTimer = 0;
let longPressStart = null;
let suppressClick = false;
function bindTouchMenu() {
  const view = $('view');
  const cancel = () => {
    clearTimeout(longPressTimer);
    longPressTimer = 0;
  };
  view.addEventListener('pointerdown', (event) => {
    suppressClick = false;
    if (event.pointerType === 'mouse' || !event.target.closest?.('[data-path]')) return;
    longPressStart = { x: event.clientX, y: event.clientY };
    longPressTimer = setTimeout(() => {
      longPressTimer = 0;
      suppressClick = true;
      onContextMenu({ preventDefault() {}, target: event.target, clientX: longPressStart.x, clientY: longPressStart.y });
    }, 500);
  });
  view.addEventListener('pointermove', (event) => {
    if (longPressTimer && Math.hypot(event.clientX - longPressStart.x, event.clientY - longPressStart.y) > 10) cancel();
  });
  view.addEventListener('pointerup', cancel);
  view.addEventListener('pointercancel', cancel);
  view.addEventListener('click', (event) => {
    if (!suppressClick) return;
    suppressClick = false;
    event.stopPropagation();
    event.preventDefault();
  }, true);
}

function setIcons() {
  const named = {
    'btn-upload': 'upload',
    'btn-newfolder': 'newFolder',
    'btn-undo': 'undo',
    'btn-trash': 'trash',
    'btn-hidden': 'eye',
    'btn-search': 'search',
    'btn-select': 'select',
    'search-close': 'close',
    'btn-back': 'back',
    'btn-forward': 'forward',
    'btn-up': 'up',
    'btn-home': 'home',
    'btn-refresh': 'refresh',
    'btn-logout': 'logout',
    'btn-settings': 'settings',
    'btn-bookmarks': 'bookmark',
    'preview-close': 'close',
    'preview-edit': 'edit',
    'preview-download': 'download',
    'preview-minimize': 'minimize',
    'preview-maximize': 'maximize',
  };
  for (const [id, name] of Object.entries(named)) $(id).innerHTML = svg(ICON_PATHS[name]);
  setPreviewMaximized($('preview').classList.contains('is-max'));
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.innerHTML = svg(ICON_PATHS[button.dataset.view]);
  });
}

function bindEvents() {
  setIcons();
  $('btn-upload').addEventListener('click', (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    showMenu(rect.left, rect.bottom + 6, [
      { label: 'Upload files…', icon: 'upload', run: () => $('file-input').click() },
      { label: 'Upload folder…', icon: 'folder', run: () => $('folder-input').click() },
    ]);
  });
  $('btn-newfolder').addEventListener('click', createFolder);
  $('preview-edit').addEventListener('click', () => state.previewEntry && startEdit(state.previewEntry));
  $('preview-minimize').addEventListener('click', minimizePreview);
  $('preview-maximize').addEventListener('click', togglePreviewMaximized);
  setupPreviewWindow();
  $('btn-undo').addEventListener('click', undo);
  $('btn-trash').addEventListener('click', () => (state.trashMode ? navigate(state.path) : openTrash()));
  $('btn-hidden').addEventListener('click', toggleHidden);
  $('btn-search').addEventListener('click', () => ($('search-bar').hidden ? openSearch() : closeSearch()));
  $('btn-select').addEventListener('click', () => setSelectMode(!state.selectMode));
  $('search-input').addEventListener('input', onSearchInput);
  $('search-input').addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
      $('view').focus();
    }
  });
  $('search-deep').addEventListener('change', (event) => {
    state.deep = event.target.checked;
    scheduleDeepSearch();
    renderView();
    renderCount();
  });
  $('search-close').addEventListener('click', closeSearch);
  $('select-all').addEventListener('click', selectAll);
  $('select-copy').addEventListener('click', () => clipboardKey('copy'));
  $('select-cut').addEventListener('click', () => clipboardKey('cut'));
  $('select-paste').addEventListener('click', () => paste());
  $('select-delete').addEventListener('click', () => trashPaths(selectedPaths()));
  $('select-download').addEventListener('click', () => downloadEntries(selectedEntries()));
  $('select-done').addEventListener('click', () => setSelectMode(false));
  syncHiddenButton();
  $('btn-bookmarks').addEventListener('click', () => toggleBookmarks());
  $('bm-panel').addEventListener('click', (event) => {
    if (event.target.closest?.('.bookmark-open')) toggleBookmarks(false);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest?.('.bm-wrap, #bm-panel')) toggleBookmarks(false);
  }, true);
  bindTouchMenu();
  for (const id of ['file-input', 'folder-input']) {
    $(id).addEventListener('change', (event) => {
      const input = event.currentTarget;
      const items = filesFromInput(input.files);
      input.value = '';
      startUpload(items, state.path);
    });
  }
  $('upload-close').addEventListener('click', () => {
    $('upload-panel').hidden = true;
  });
  $('upload-retry').addEventListener('click', () => {
    const { dir, items } = failedUploads;
    if (dir && items.length) startUpload(items, dir);
  });
  $('dialog-ok').addEventListener('click', () => closeDialog(true));
  $('dialog-cancel').addEventListener('click', () => closeDialog(false));
  document.querySelectorAll('[data-dialog-cancel]').forEach((node) => node.addEventListener('click', () => closeDialog(false)));
  $('view').addEventListener('contextmenu', onContextMenu);
  $('view').addEventListener('dragstart', onDragStart);
  bindFolderDrops();
  bindMarquee();
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest?.('.ctx-menu')) closeMenu();
  }, true);
  // A press on empty space, anywhere outside the items, clears the selection. Modifier clicks and form controls keep it.
  document.addEventListener('pointerdown', (event) => {
    if ($('app').hidden || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (event.target.closest?.('[data-path], .ctx-menu, .select-bar, #dialog, #upload-panel, input, textarea, select')) return;
    if (!state.selected.size) return;
    state.selected = new Set();
    markFocus();
  });
  document.addEventListener('scroll', closeMenu, true);
  window.addEventListener('resize', closeMenu);
  setupDrops();
  initSidebarResize();
  renderBookmarks();
  $('login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('login-btn');
    button.disabled = true;
    $('login-error').textContent = '';
    try {
      await api('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: $('login-pass').value }),
      });
      $('login-pass').value = '';
      await enter();
    } catch (error) {
      $('login-error').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
  $('btn-logout').addEventListener('click', async () => {
    await api('/api/logout', { method: 'POST' }).catch(() => {});
    showLogin();
  });
  $('btn-back').addEventListener('click', goBack);
  $('btn-forward').addEventListener('click', goForward);
  $('btn-up').addEventListener('click', goUp);
  $('btn-home').addEventListener('click', () => navigate(''));
  $('btn-refresh').addEventListener('click', refresh);
  document.querySelectorAll('[data-clear-recent]').forEach((button) => button.addEventListener('click', clearRecent));
  $('btn-settings').addEventListener('click', openSettings);
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => setView(button.dataset.view));
  });
  document.querySelectorAll('[data-close]').forEach((node) => node.addEventListener('click', closePreview));
  // An outside click only hides the window; the file stays in the dock until it is closed there.
  document.querySelectorAll('[data-dismiss]').forEach((node) => node.addEventListener('click', () => closePreview({ keepInDock: true })));
  document.addEventListener('keydown', onKeyDown);
}

async function boot() {
  bindEvents();
  setupLoginTheme();
  try {
    const session = await api('/api/session');
    if (session.authenticated) await enter();
    else showLogin();
  } catch (error) {
    showLogin(error.message);
  }
}

boot();
