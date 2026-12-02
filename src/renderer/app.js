(() => {
  const VIEW_MODES = ['list', 'icons', 'thumbnails'];
  const THUMB_SIZES = [64, 96, 128, 192, 256];

  const storedView = localStorage.getItem('appfolio.viewMode');
  const storedSize = Number(localStorage.getItem('appfolio.thumbSize'));

  const state = {
    home: '',
    path: '',
    history: [],
    historyIndex: -1,
    entries: [],
    byPath: new Map(),
    selected: new Set(),
    anchor: null,
    sortKey: 'name',
    sortDesc: false,
    showHidden: false,
    viewMode: VIEW_MODES.includes(storedView) ? storedView : 'list',
    thumbSize: THUMB_SIZES.includes(storedSize) ? storedSize : 128,
  };

  const el = {
    back: document.getElementById('btn-back'),
    forward: document.getElementById('btn-forward'),
    up: document.getElementById('btn-up'),
    refresh: document.getElementById('btn-refresh'),
    hidden: document.getElementById('btn-hidden'),
    addressForm: document.getElementById('address-form'),
    address: document.getElementById('address'),
    viewButtons: document.querySelectorAll('[data-view]'),
    thumbSize: document.getElementById('thumb-size'),
    sidebar: document.getElementById('sidebar'),
    favorites: document.getElementById('favorites'),
    content: document.getElementById('content'),
    listHeader: document.getElementById('list-header'),
    list: document.getElementById('file-list'),
    empty: document.getElementById('empty'),
    error: document.getElementById('error'),
    status: document.getElementById('status'),
    sortButtons: document.querySelectorAll('[data-sort]'),
  };

  const formatSize = (bytes) => {
    if (bytes === 0) return '--';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit += 1;
    }
    return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
  };

  const formatDate = (ms) => (ms ? new Date(ms).toLocaleString() : '--');

  const parentOf = (p) => {
    const trimmed = p.replace(/\/+$/, '');
    const idx = trimmed.lastIndexOf('/');
    return idx <= 0 ? '/' : trimmed.slice(0, idx);
  };

  const sortEntries = (entries) => {
    const dir = state.sortDesc ? -1 : 1;
    return [...entries].sort((a, b) => {
      // Folders always come first, regardless of sort key.
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      const av = a[state.sortKey];
      const bv = b[state.sortKey];
      if (typeof av === 'string') return av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' }) * dir;
      return (av - bv) * dir;
    });
  };

  const showError = (message) => {
    el.error.textContent = message;
    el.error.hidden = !message;
  };

  const renderSidebar = async () => {
    const favorites = await window.folio.favorites();
    el.favorites.replaceChildren(
      ...favorites.map((fav) => {
        const li = document.createElement('li');
        li.textContent = fav.name;
        li.title = fav.path;
        li.dataset.path = fav.path;
        li.addEventListener('click', () => navigate(fav.path));
        return li;
      }),
    );
    updateSidebarActive();
  };

  const updateSidebarActive = () => {
    el.favorites.querySelectorAll('li').forEach((li) => {
      li.classList.toggle('active', li.dataset.path === state.path);
    });
  };

  const isTypingTarget = (target) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);

  const setStatus = (text, isError = false) => {
    el.status.textContent = text;
    el.status.classList.toggle('status-error', isError);
  };

  const sortedPaths = () => sortEntries(state.entries).map((e) => e.path);

  const rangeBetween = (fromPath, toPath) => {
    const order = sortedPaths();
    const a = order.indexOf(fromPath);
    const b = order.indexOf(toPath);
    if (a < 0 || b < 0) return [toPath];
    return order.slice(Math.min(a, b), Math.max(a, b) + 1);
  };

  const createItem = (entry) => {
    const li = document.createElement('li');
    li.dataset.path = entry.path;

    const img = document.createElement('img');
    img.className = 'preview';
    img.alt = '';
    img.draggable = false;

    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = entry.name;

    if (state.viewMode === 'list') {
      const nameCell = document.createElement('span');
      nameCell.className = 'name-cell';
      nameCell.append(img, name);

      const modified = document.createElement('span');
      modified.className = 'meta';
      modified.textContent = formatDate(entry.modifiedMs);

      const size = document.createElement('span');
      size.className = 'meta';
      size.textContent = entry.isDirectory ? '--' : formatSize(entry.size);

      li.append(nameCell, modified, size);
    } else {
      const frame = document.createElement('div');
      frame.className = 'tile-frame';
      frame.append(img);
      li.append(frame, name);
    }
    return li;
  };

  // Previews load only when scrolled into view, so large folders stay responsive.
  let previewObserver = null;

  const loadPreview = async (li) => {
    const entry = state.byPath.get(li.dataset.path);
    if (!entry) return;
    const img = li.querySelector('img.preview');
    const wantsThumbnail = state.viewMode === 'thumbnails' && !entry.isDirectory;

    let src = wantsThumbnail
      ? await window.folio.thumbnail(entry.path, state.thumbSize).catch(() => null)
      : null;
    if (!src) src = await window.folio.icon(entry.path).catch(() => null);

    // The row may have been re-rendered while the preview was loading.
    if (src && li.isConnected) img.src = src;
  };

  const observePreviews = () => {
    previewObserver?.disconnect();
    previewObserver = new IntersectionObserver(
      (observed) => {
        for (const { isIntersecting, target } of observed) {
          if (!isIntersecting) continue;
          previewObserver.unobserve(target);
          loadPreview(target);
        }
      },
      { root: el.list, rootMargin: '200px' },
    );
    el.list.querySelectorAll('li[data-path]').forEach((li) => previewObserver.observe(li));
  };

  const updateStatus = () => {
    const total = state.entries.length;
    const count = state.selected.size;
    if (count === 1) {
      const entry = state.byPath.get([...state.selected][0]);
      if (entry) {
        setStatus(`${entry.name}  ·  ${entry.isDirectory ? 'Folder' : formatSize(entry.size)}`);
        return;
      }
    }
    if (count > 1) {
      setStatus(`${count} of ${total} selected`);
      return;
    }
    setStatus(`${total} item${total === 1 ? '' : 's'}`);
  };

  const updateSelection = () => {
    el.list.querySelectorAll('li[data-path]').forEach((li) => {
      li.classList.toggle('selected', state.selected.has(li.dataset.path));
    });
    updateStatus();
  };

  const renderList = () => {
    el.list.className = `file-list view-${state.viewMode}`;
    el.list.replaceChildren(...sortEntries(state.entries).map(createItem));
    el.empty.hidden = state.entries.length > 0;
    updateSelection();
    observePreviews();
  };

  const renderToolbar = () => {
    if (document.activeElement !== el.address) el.address.value = state.path;
    el.back.disabled = state.historyIndex <= 0;
    el.forward.disabled = state.historyIndex >= state.history.length - 1;
    el.up.disabled = parentOf(state.path) === state.path;
    el.hidden.classList.toggle('active', state.showHidden);
    el.viewButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.view === state.viewMode));
    el.thumbSize.hidden = state.viewMode !== 'thumbnails';
    el.thumbSize.value = String(state.thumbSize);
    el.listHeader.hidden = state.viewMode !== 'list';
    el.sortButtons.forEach((btn) => {
      const isActive = btn.dataset.sort === state.sortKey;
      btn.classList.toggle('sorted', isActive);
      btn.classList.toggle('desc', isActive && state.sortDesc);
    });
    updateSidebarActive();
  };

  const load = async (dirPath) => {
    try {
      const result = await window.folio.list(dirPath, { showHidden: state.showHidden });
      const changedFolder = result.path !== state.path;
      state.path = result.path;
      state.entries = result.entries;
      state.byPath = new Map(result.entries.map((e) => [e.path, e]));
      // Keep selection across refreshes, but drop items that no longer exist.
      state.selected = changedFolder
        ? new Set()
        : new Set([...state.selected].filter((p) => state.byPath.has(p)));
      if (changedFolder) state.anchor = null;
      showError('');
    } catch (err) {
      state.entries = [];
      state.byPath = new Map();
      state.selected = new Set();
      showError(`Cannot open "${dirPath}": ${err.message}`);
    }
    renderToolbar();
    renderList();
  };

  // Navigating truncates forward history, like a browser.
  const navigate = (dirPath, { record = true } = {}) => {
    if (record) {
      state.history = state.history.slice(0, state.historyIndex + 1);
      state.history.push(dirPath);
      state.historyIndex = state.history.length - 1;
    }
    return load(dirPath);
  };

  const goBack = () => {
    if (state.historyIndex <= 0) return;
    state.historyIndex -= 1;
    load(state.history[state.historyIndex]);
  };

  const goForward = () => {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex += 1;
    load(state.history[state.historyIndex]);
  };

  const goUp = () => {
    const parent = parentOf(state.path);
    if (parent !== state.path) navigate(parent);
  };

  const selectOnly = (entryPath) => {
    state.selected = new Set([entryPath]);
    state.anchor = entryPath;
    updateSelection();
  };

  const clearSelection = () => {
    state.selected = new Set();
    state.anchor = null;
    updateSelection();
  };

  const selectAll = () => {
    state.selected = new Set(state.entries.map((e) => e.path));
    updateSelection();
  };

  // Click = single, Cmd/Ctrl = toggle, Shift = range from the last clicked item.
  const onItemClick = (event, entryPath) => {
    if (event.shiftKey && state.anchor) {
      state.selected = new Set(rangeBetween(state.anchor, entryPath));
    } else if (event.metaKey || event.ctrlKey) {
      const next = new Set(state.selected);
      if (next.has(entryPath)) next.delete(entryPath);
      else next.add(entryPath);
      state.selected = next;
      state.anchor = entryPath;
    } else {
      state.selected = new Set([entryPath]);
      state.anchor = entryPath;
    }
    updateSelection();
  };

  const activate = async (entry) => {
    if (!entry) return;
    if (entry.isDirectory) {
      navigate(entry.path);
    } else {
      const error = await window.folio.open(entry.path);
      if (error) showError(`Could not open "${entry.name}": ${error}`);
    }
  };

  const startRename = (targetPath) => {
    const entry = state.byPath.get(targetPath);
    const li = el.list.querySelector(`li[data-path="${CSS.escape(targetPath)}"]`);
    const nameEl = li?.querySelector('.name');
    if (!entry || !nameEl) return;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'rename-input';
    input.value = entry.name;
    input.spellcheck = false;

    let finished = false;
    const finish = async (commit) => {
      if (finished) return;
      finished = true;
      input.replaceWith(nameEl);

      const newName = input.value.trim();
      if (!commit || !newName || newName === entry.name) return;
      try {
        await window.folio.rename(targetPath, newName);
        await load(state.path);
      } catch (err) {
        setStatus(`Could not rename "${entry.name}": ${err.message}`, true);
      }
    };

    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation());

    nameEl.replaceWith(input);
    // Preselect the base name so typing replaces it but keeps the extension.
    const dot = entry.isDirectory ? -1 : entry.name.lastIndexOf('.');
    input.focus();
    input.setSelectionRange(0, dot > 0 ? dot : entry.name.length);
    input.scrollIntoView({ block: 'nearest' });
  };

  const reportResult = ({ count, errors }, verb) => {
    if (errors.length) {
      setStatus(`${verb} ${count} item${count === 1 ? '' : 's'}; ${errors.length} failed: ${errors[0].message}`, true);
    } else if (count) {
      setStatus(`${verb} ${count} item${count === 1 ? '' : 's'}`);
    }
  };

  // Shared by context menu, Edit/keyboard shortcuts, and menu items.
  const runAction = async (action, { paths = [...state.selected], pasteTarget = state.path } = {}) => {
    const entries = paths.map((p) => state.byPath.get(p)).filter(Boolean);
    try {
      switch (action) {
        case 'open':
          if (entries.length === 1) return activate(entries[0]);
          for (const entry of entries.filter((e) => !e.isDirectory)) {
            const error = await window.folio.open(entry.path);
            if (error) showError(`Could not open "${entry.name}": ${error}`);
          }
          return;
        case 'cut':
        case 'copy':
          if (!paths.length) return;
          await window.folio.setClipboard(action, paths);
          setStatus(`${action === 'cut' ? 'Cut' : 'Copied'} ${paths.length} item${paths.length === 1 ? '' : 's'}`);
          return;
        case 'paste': {
          const result = await window.folio.paste(pasteTarget);
          await load(state.path);
          return reportResult(result, 'Moved or copied');
        }
        case 'duplicate': {
          if (!paths.length) return;
          const result = await window.folio.duplicate(paths);
          await load(state.path);
          return reportResult(result, 'Duplicated');
        }
        case 'rename':
          if (paths.length === 1) startRename(paths[0]);
          return;
        case 'trash': {
          if (!paths.length) return;
          const errors = [];
          for (const p of paths) {
            try {
              await window.folio.trash(p);
            } catch (err) {
              errors.push({ path: p, message: err.message });
            }
          }
          await load(state.path);
          return reportResult({ count: paths.length - errors.length, errors }, 'Moved to Trash');
        }
        case 'newFolder':
          return newFolder();
        case 'selectAll':
          return selectAll();
        case 'refresh':
          return load(state.path);
        default:
          return undefined;
      }
    } catch (err) {
      setStatus(`${action} failed: ${err.message}`, true);
    }
  };

  const openSelected = () => {
    if (state.selected.size === 1) activate(state.byPath.get([...state.selected][0]));
  };

  const setViewMode = (mode) => {
    if (!VIEW_MODES.includes(mode)) return;
    state.viewMode = mode;
    localStorage.setItem('appfolio.viewMode', mode);
    renderToolbar();
    renderList();
  };

  const setThumbSize = (size) => {
    if (!THUMB_SIZES.includes(size)) return;
    state.thumbSize = size;
    localStorage.setItem('appfolio.thumbSize', String(size));
    renderToolbar();
    renderList();
  };

  // Typed paths: "~" expands to home; only existing folders are accepted.
  const expandPath = (input) => {
    if (input === '~') return state.home;
    if (input.startsWith('~/')) return `${state.home}${input.slice(1)}`;
    return input;
  };

  const rejectAddress = (input, message) => {
    el.address.classList.add('invalid');
    setStatus(`"${input}": ${message}`, true);
  };

  el.addressForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = el.address.value.trim();
    const target = expandPath(input);
    el.address.classList.remove('invalid');

    if (!target.startsWith('/')) return rejectAddress(input, 'enter an absolute path');
    try {
      const stat = await window.folio.stat(target);
      if (!stat.isDirectory) return rejectAddress(input, 'not a folder');
      el.address.blur();
      navigate(target.replace(/(.)\/+$/, '$1'));
    } catch {
      rejectAddress(input, 'folder does not exist');
    }
  });

  el.address.addEventListener('input', () => el.address.classList.remove('invalid'));
  el.address.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    el.address.value = state.path;
    el.address.classList.remove('invalid');
    el.address.blur();
  });

  const sortBy = (key) => {
    if (state.sortKey === key) {
      state.sortDesc = !state.sortDesc;
    } else {
      state.sortKey = key;
      state.sortDesc = false;
    }
    renderToolbar();
    renderList();
  };

  const toggleHidden = () => {
    state.showHidden = !state.showHidden;
    load(state.path);
  };

  const toggleSidebar = () => el.sidebar.classList.toggle('collapsed');

  const newFolder = async () => {
    try {
      const created = await window.folio.mkdir(state.path);
      await load(state.path);
      selectOnly(created);
      startRename(created);
    } catch (err) {
      setStatus(`Could not create folder: ${err.message}`, true);
    }
  };

  // Menu accelerators handle Cmd+C/X/V/A/R/N and the rest. These keys have no menu item.
  document.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Enter' && !mod && e.target === document.body) {
      e.preventDefault();
      openSelected();
    } else if (e.key === 'F2' || (e.key === 'Enter' && mod)) {
      e.preventDefault();
      runAction('rename');
    } else if (e.key === 'Backspace' && mod) {
      e.preventDefault();
      runAction('trash');
    } else if (e.key.toLowerCase() === 'd' && mod && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      runAction('duplicate');
    } else if (e.key === 'Escape') {
      clearSelection();
    }
  });

  el.list.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-path]');
    if (li) onItemClick(e, li.dataset.path);
    else clearSelection();
  });
  el.list.addEventListener('dblclick', (e) => {
    const li = e.target.closest('li[data-path]');
    if (li) activate(state.byPath.get(li.dataset.path));
  });
  el.list.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const li = e.target.closest('li[data-path]');
    let pasteTarget = state.path;
    if (li) {
      const entryPath = li.dataset.path;
      if (!state.selected.has(entryPath)) selectOnly(entryPath);
      // Pasting onto a single right-clicked folder pastes inside it, like Finder.
      const entry = state.byPath.get(entryPath);
      if (state.selected.size === 1 && entry?.isDirectory) pasteTarget = entry.path;
    } else {
      clearSelection();
    }
    window.folio.showContextMenu({ paths: [...state.selected], currentDir: state.path, pasteTarget });
  });

  window.folio.onContextAction(({ action, paths, pasteTarget }) => runAction(action, { paths, pasteTarget }));

  el.back.addEventListener('click', goBack);
  el.forward.addEventListener('click', goForward);
  el.up.addEventListener('click', goUp);
  el.refresh.addEventListener('click', () => load(state.path));
  el.hidden.addEventListener('click', toggleHidden);
  el.sortButtons.forEach((btn) => btn.addEventListener('click', () => sortBy(btn.dataset.sort)));
  el.viewButtons.forEach((btn) => btn.addEventListener('click', () => setViewMode(btn.dataset.view)));
  el.thumbSize.addEventListener('change', () => setThumbSize(Number(el.thumbSize.value)));

  window.folio.onMenu('menu:back', goBack);
  window.folio.onMenu('menu:forward', goForward);
  window.folio.onMenu('menu:up', goUp);
  window.folio.onMenu('menu:refresh', () => load(state.path));
  window.folio.onMenu('menu:toggle-hidden', toggleHidden);
  window.folio.onMenu('menu:toggle-sidebar', toggleSidebar);
  window.folio.onMenu('menu:new-folder', newFolder);
  window.folio.onMenu('menu:home', async () => navigate(await window.folio.home()));
  window.folio.onMenu('menu:view', setViewMode);
  window.folio.onMenu('menu:cut', () => runAction('cut'));
  window.folio.onMenu('menu:copy', () => runAction('copy'));
  window.folio.onMenu('menu:paste', () => runAction('paste'));
  window.folio.onMenu('menu:select-all', () => runAction('selectAll'));
  window.folio.onMenu('menu:focus-address', () => {
    el.address.focus();
    el.address.select();
  });

  const init = async () => {
    state.home = await window.folio.home();
    await renderSidebar();
    await navigate(state.home);
  };

  init();
})();
