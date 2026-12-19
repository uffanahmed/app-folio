const $ = (id) => document.getElementById(id);
const enc = encodeURIComponent;

const VIEW_KEY = 'folio.remote.view';
const THUMB_KINDS = new Set(['image', 'video', 'pdf']);
const KIND_LABEL = { folder: 'Folder', image: 'Image', video: 'Video', audio: 'Audio', pdf: 'PDF', text: 'Text', file: 'Document' };
const TEXT_PREVIEW_BYTES = 262144;

const ICON_PATHS = {
  folder: ['M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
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
  refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
  logout: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 8l-4 4 4 4', 'M6 12h11'],
  download: ['M12 4v11', 'M7 10l5 5 5-5', 'M5 20h14'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
};

const state = {
  roots: [],
  path: '',
  entries: [],
  history: [],
  forward: [],
  view: localStorage.getItem(VIEW_KEY) || 'list',
  sort: { key: 'name', dir: 1 },
  focus: 0,
  previewPath: null,
  navToken: 0,
  listings: new Map(),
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
  return [...list].sort((a, b) => (b.isDirectory - a.isDirectory) || dir * compare(a, b));
}

// The entries the current view shows, in display order. Keyboard focus indexes into this list.
function visible() {
  if (state.path === '') return state.roots.map(rootEntry);
  return sortEntries(state.entries);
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
  state.listings.clear();
  setStatus('Loading…');
  try {
    const [rootsBody, listBody] = await Promise.all([
      api('/api/roots'),
      target === '' ? null : api(`/api/list?path=${enc(target)}`),
    ]);
    if (token !== state.navToken) return;
    state.roots = rootsBody.roots;
    state.path = target;
    state.entries = listBody?.entries ?? [];
    const names = visible();
    const index = focusName ? names.findIndex((entry) => entry.name === focusName) : -1;
    state.focus = Math.max(0, index);
    renderAll();
  } catch (error) {
    if (token === state.navToken) setStatus(error.message, true);
  }
}

function navigate(target, focusName = null) {
  if (target === state.path) return;
  state.history.push(state.path);
  state.forward = [];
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
  load(state.path, visible()[state.focus]?.name ?? null);
}

function select(index) {
  const count = visible().length;
  if (!count) return;
  state.focus = Math.min(Math.max(index, 0), count - 1);
  markFocus();
}

function moveFocus(delta) {
  select(state.focus + delta);
}

function activate(index) {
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
  renderAll();
}

/* ---------- rendering ---------- */

function renderAll() {
  renderCrumbs();
  renderToolbar();
  renderView();
  renderCount();
}

function renderCrumbs() {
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
}

function renderToolbar() {
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.view === state.view));
  });
  $('btn-back').disabled = state.history.length === 0;
  $('btn-forward').disabled = state.forward.length === 0;
  $('btn-up').disabled = parentOf(state.path) === null;
}

function renderCount() {
  const count = visible().length;
  $('count').textContent = count ? `${count} item${count === 1 ? '' : 's'}` : '';
}

function renderView() {
  const view = $('view');
  view.dataset.mode = state.view;
  if (state.view === 'columns') {
    renderColumns();
    return;
  }
  const items = visible();
  if (!items.length) {
    view.replaceChildren();
    setStatus(state.path === '' ? 'No shared locations yet. Turn on folders in the Folio control panel on your Mac.' : 'This folder is empty.');
    return;
  }
  setStatus('');
  view.replaceChildren(state.view === 'list' ? listNode(items) : gridNode(items, state.view === 'thumbnails'));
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
  const rows = items.map((entry, index) => h('div', {
    class: 'row',
    'data-index': index,
    onclick: () => select(index),
    ondblclick: () => activate(index),
  },
  h('div', { class: 'cell name' }, art(entry, false), h('span', { class: 'label', text: entry.name })),
  h('div', { class: 'cell muted', text: formatDate(entry.modifiedMs) }),
  h('div', { class: 'cell muted', text: entry.isDirectory ? '—' : formatBytes(entry.size) }),
  h('div', { class: 'cell muted', text: KIND_LABEL[entry.kind] })));
  return h('div', { class: 'list' }, head, ...rows);
}

function gridNode(items, thumbs) {
  const tiles = items.map((entry, index) => h('div', {
    class: 'tile',
    'data-index': index,
    title: entry.name,
    onclick: () => select(index),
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
    onclick: () => (isFocused ? select(focusIndex) : (entry.isDirectory ? navigate(entry.path) : openPreview(entry))),
    ondblclick: isFocused ? () => activate(focusIndex) : null,
  }, art(entry, false), h('span', { class: 'label', text: entry.name }),
  entry.isDirectory ? h('span', { class: 'chevron', 'aria-hidden': 'true', text: '›' }) : null);
}

async function renderColumns() {
  const token = state.navToken;
  const chain = ancestry();
  const columns = [{ entries: state.roots.map(rootEntry), selected: chain[0] ?? null, last: chain.length === 0 }];
  for (let i = 0; i < chain.length; i += 1) {
    const last = i === chain.length - 1;
    const entries = last ? visible() : sortEntries((await listing(chain[i])));
    if (token !== state.navToken) return;
    columns.push({ entries, selected: last ? null : chain[i + 1], last });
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
    state.listings.set(dir, api(`/api/list?path=${enc(dir)}`).then((body) => body.entries));
  }
  return state.listings.get(dir);
}

function markFocus() {
  const view = $('view');
  view.querySelectorAll('[data-index]').forEach((node) => {
    const active = Number(node.dataset.index) === state.focus;
    node.classList.toggle('is-focus', active);
    node.setAttribute('aria-selected', String(active));
  });
  view.querySelector('.is-focus')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
  state.previewPath = entry.path;
  $('preview-title').textContent = entry.name;
  $('preview-download').href = `/api/file?path=${enc(entry.path)}&download=1`;
  $('preview-body').replaceChildren(previewContent(entry));
  $('preview').hidden = false;
}

function closePreview() {
  if ($('preview').hidden) return;
  $('preview').hidden = true;
  $('preview-body').replaceChildren();
  state.previewPath = null;
}

function stepPreview(delta) {
  const files = visible().filter((entry) => !entry.isDirectory);
  const index = files.findIndex((entry) => entry.path === state.previewPath);
  const next = files[index + delta];
  if (index >= 0 && next) openPreview(next);
}

function previewContent(entry) {
  const src = `/api/file?path=${enc(entry.path)}`;
  switch (entry.kind) {
    case 'image':
      return h('img', { class: 'media', src, alt: entry.name });
    case 'video':
      return h('video', { class: 'media', src, controls: true, autoplay: true, playsinline: true });
    case 'audio':
      return h('div', { class: 'audio-wrap' }, iconNode('audio'), h('audio', { src, controls: true, autoplay: true }));
    case 'pdf':
      return h('iframe', { class: 'frame', src, title: entry.name });
    case 'text': {
      const pre = h('pre', { class: 'text', text: 'Loading…' });
      loadText(entry, pre);
      return pre;
    }
    default:
      return h('div', { class: 'nopreview' },
        iconNode(entry.kind),
        h('p', { text: 'No preview for this file type.' }),
        h('a', { class: 'btn primary', href: `${src}&download=1`, text: 'Download' }));
  }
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
    const total = Number(res.headers.get('Content-Range')?.split('/')[1] ?? 0);
    const note = total > TEXT_PREVIEW_BYTES ? `\n\n— showing the first ${formatBytes(TEXT_PREVIEW_BYTES)} —` : '';
    pre.textContent = text + note;
  } catch (error) {
    if (pre.isConnected) pre.textContent = error.message;
  }
}

/* ---------- auth ---------- */

function showLogin(message = '') {
  closePreview();
  $('app').hidden = true;
  $('login').hidden = false;
  $('login-error').textContent = message;
  $('login-user').focus();
}

async function enter() {
  $('login').hidden = true;
  $('app').hidden = false;
  state.history = [];
  state.forward = [];
  await load('');
}

/* ---------- keyboard ---------- */

function onKeyDown(event) {
  if ($('app').hidden) return;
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

  const gridView = state.view === 'icons' || state.view === 'thumbnails';
  let handled = true;
  if (event.altKey && key === 'ArrowLeft') goBack();
  else if (event.altKey && key === 'ArrowRight') goForward();
  else if (mod && key === 'ArrowUp') goUp();
  else if (mod && key === 'ArrowDown') activateFocused();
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
  else handled = false;
  if (handled) event.preventDefault();
}

/* ---------- wiring ---------- */

function setIcons() {
  const named = {
    'btn-back': 'back',
    'btn-forward': 'forward',
    'btn-up': 'up',
    'btn-home': 'home',
    'btn-refresh': 'refresh',
    'btn-logout': 'logout',
    'preview-close': 'close',
    'preview-download': 'download',
  };
  for (const [id, name] of Object.entries(named)) $(id).innerHTML = svg(ICON_PATHS[name]);
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.innerHTML = svg(ICON_PATHS[button.dataset.view]);
  });
}

function bindEvents() {
  setIcons();
  $('login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('login-btn');
    button.disabled = true;
    $('login-error').textContent = '';
    try {
      await api('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: $('login-user').value, password: $('login-pass').value }),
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
  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => setView(button.dataset.view));
  });
  document.querySelectorAll('[data-close]').forEach((node) => node.addEventListener('click', closePreview));
  document.addEventListener('keydown', onKeyDown);
}

async function boot() {
  bindEvents();
  try {
    const session = await api('/api/session');
    if (session.authenticated) await enter();
    else showLogin();
  } catch (error) {
    showLogin(error.message);
  }
}

boot();
