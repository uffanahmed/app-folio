import { api } from '../api.js';
import { state } from '../state.js';
import { on } from '../events/bus.js';
import { load } from '../navigation.js';
import { svg } from './icons.js';
import { setStatus } from './status.js';
import { createPaneTab, panePath, recordPanePath } from '../utils/pane-history.js';

const $ = (id) => document.getElementById(id);
let tabs = [];
let current;
let request = 0;
let loading = false;
const isOpen = () => !$('split-pane').hidden;
export const rightPanePath = () => isOpen() && current ? panePath(current) : null;
const message = (text) => { $('split-status').textContent = text; };

const updateControls = () => {
  $('split-from-left').disabled = !state.selected.size || !current?.entries;
  $('split-from-right').disabled = !current?.selected.size;
};

const renderTabs = () => {
  const select = $('split-tabs');
  select.replaceChildren(...tabs.map((tab, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    const path = panePath(tab);
    option.textContent = path.split('/').filter(Boolean).at(-1) || '/';
    option.title = path;
    option.selected = tab === current;
    return option;
  }));
  $('split-close-tab').disabled = tabs.length < 2;
};

const render = () => {
  renderTabs();
  $('split-path').value = panePath(current);
  $('split-back').disabled = current.index === 0;
  $('split-forward').disabled = current.index >= current.history.length - 1;
  $('split-files').replaceChildren(...current.entries.map((entry) => {
    const row = document.createElement('li');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.setAttribute('aria-label', `Select ${entry.name}`);
    check.checked = current.selected.has(entry.path);
    check.addEventListener('change', () => {
      if (check.checked) current.selected.add(entry.path);
      else current.selected.delete(entry.path);
      updateControls();
    });
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = svg(entry.isDirectory ? 'folder' : 'document');
    button.append(document.createTextNode(entry.name));
    button.title = entry.path;
    button.addEventListener('click', async () => {
      if (entry.isDirectory) return browse(entry.path);
      try {
        const error = await api.open(entry.path);
        if (error) message(`Could not open "${entry.name}": ${error}`);
      } catch (error) {
        message(`Could not open "${entry.name}": ${error.message}`);
      }
    });
    row.append(check, button);
    return row;
  }));
  updateControls();
};

const browse = async (target, index = null) => {
  const tab = current;
  const token = ++request;
  const oldPath = panePath(tab);
  loading = true;
  message(`Opening ${target}…`);
  try {
    const { path, entries } = await api.list(target, { showHidden: state.showHidden });
    if (token !== request) return;
    recordPanePath(tab, path, index);
    tab.entries = entries.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory)
      || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    const selected = path === oldPath ? tab.selected : new Set();
    tab.selected = new Set(entries.filter((entry) => selected.has(entry.path)).map((entry) => entry.path));
    render();
    message(entries.length ? `${entries.length} items` : 'This folder is empty.');
  } catch (error) {
    if (token === request) {
      $('split-path').value = oldPath;
      message(`Could not open "${target}": ${error.message}`);
    }
  } finally {
    if (token === request) loading = false;
  }
};

export const refreshRightPane = () => {
  if (!loading && rightPanePath()) return browse(rightPanePath());
  return undefined;
};

const addTab = (path) => {
  current = createPaneTab(path);
  tabs.push(current);
  render();
  return browse(path);
};

const send = async (fromLeft) => {
  const paths = [...(fromLeft ? state.selected : current.selected)];
  const destination = fromLeft ? rightPanePath() : state.path;
  if (!paths.length || !destination) return;
  try {
    const mode = await api.confirmTransfer(paths, destination, destination);
    if (!mode) return;
    const result = await api.transfer(paths, destination, mode);
    if (!state.search) await load(state.path);
    await refreshRightPane();
    const text = `${result.count} item(s) ${mode === 'move' ? 'moved' : 'copied'}${result.cancelled ? ' before stopping' : ''}.`;
    setStatus(result.errors.length ? `${text} ${result.errors[0].message}` : text, result.errors.length > 0);
  } catch (error) {
    setStatus(`Transfer failed: ${error.message}`, true);
  }
};

export const initSplitPane = () => {
  $('toggle-split').addEventListener('click', () => {
    const opening = !isOpen();
    $('split-pane').hidden = !opening;
    $('toggle-split').setAttribute('aria-pressed', String(opening));
    if (!opening) {
      request += 1;
      loading = false;
      return;
    }
    if (!current) void addTab(state.path || state.home);
    else void refreshRightPane();
  });
  $('split-address').addEventListener('submit', (event) => {
    event.preventDefault();
    const target = $('split-path').value.trim();
    if (!target.startsWith('/')) return message('Enter an absolute folder path.');
    void browse(target);
  });
  $('split-pick').addEventListener('click', async () => {
    try {
      const path = await api.pickFolder();
      if (path && isOpen()) await browse(path);
    } catch (error) {
      message(`Could not choose a folder: ${error.message}`);
    }
  });
  $('split-tabs').addEventListener('change', () => {
    current = tabs[Number($('split-tabs').value)];
    render();
    void browse(panePath(current));
  });
  $('split-new-tab').addEventListener('click', () => void addTab(panePath(current)));
  $('split-close-tab').addEventListener('click', () => {
    const index = tabs.indexOf(current);
    tabs.splice(index, 1);
    current = tabs[Math.min(index, tabs.length - 1)];
    render();
    void browse(panePath(current));
  });
  $('split-back').addEventListener('click', () => void browse(current.history[current.index - 1], current.index - 1));
  $('split-forward').addEventListener('click', () => void browse(current.history[current.index + 1], current.index + 1));
  $('split-from-left').addEventListener('click', () => void send(true));
  $('split-from-right').addEventListener('click', () => void send(false));
  document.addEventListener('keydown', (event) => {
    if (!isOpen() || !event.metaKey || !event.shiftKey || event.altKey || event.ctrlKey || event.repeat
      || event.target.closest?.('input, textarea, select, [contenteditable], dialog')) return;
    const button = event.key === 'ArrowRight' ? $('split-from-left') : event.key === 'ArrowLeft' ? $('split-from-right') : null;
    if (!button || button.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    button.click();
  }, { capture: true });
  on('selection-changed', updateControls);
  on('list-rendered', updateControls);
};
