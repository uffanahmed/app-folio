import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { STORAGE_KEYS } from '../config.js';
import { formatDate, formatSize } from '../utils/format.js';
import { on } from '../events/bus.js';
import { createLargePreview, kindLabel } from '../views/large-preview.js';
import { showError } from './status.js';
import { syncPanelResizers } from './panel-resize.js';

let renderToken = 0;
let renderedKey = null;

const row = (label, value) => {
  if (value === null || value === undefined || value === '') return null;
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = value;
  return [dt, dd];
};

const detailList = (rows) => {
  const dl = document.createElement('dl');
  dl.className = 'info-details';
  dl.append(...rows.filter(Boolean).flat());
  return dl;
};

const heading = (text, sub) => {
  const wrap = document.createElement('div');
  wrap.className = 'info-heading';
  const title = document.createElement('div');
  title.className = 'info-name';
  title.textContent = text;
  const kind = document.createElement('div');
  kind.className = 'info-kind';
  kind.textContent = sub;
  wrap.append(title, kind);
  return wrap;
};

const actionButton = (label, onClick) => {
  const btn = document.createElement('button');
  btn.className = 'info-action';
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
};

const parentDir = (p) => p.slice(0, p.lastIndexOf('/')) || '/';

const singleView = (info) => {
  const entry = { ...info, extension: info.extension };
  const sizeText = info.isDirectory
    ? `${info.itemCount ?? '--'} item${info.itemCount === 1 ? '' : 's'}`
    : `${formatSize(info.size)} (${info.size.toLocaleString()} bytes)`;

  const actions = document.createElement('div');
  actions.className = 'info-actions';
  actions.append(
    actionButton('Open', async () => {
      const error = await api.open(info.path);
      if (error) showError(`Could not open "${info.name}": ${error}`);
    }),
    actionButton('Reveal in Finder', () => api.reveal(info.path)),
  );

  return [
    createLargePreview(entry),
    heading(info.name, kindLabel(entry)),
    detailList([
      row(info.isDirectory ? 'Contents' : 'Size', sizeText),
      row('Created', formatDate(info.createdMs)),
      row('Modified', formatDate(info.modifiedMs)),
      row('Last opened', formatDate(info.accessedMs)),
      row('Permissions', info.permissions),
      row('Where', parentDir(info.path)),
      row('Link to', info.linkTarget),
    ]),
    actions,
  ];
};

const multiView = (entries) => {
  const folders = entries.filter((e) => e.isDirectory).length;
  const bytes = entries.reduce((sum, e) => sum + (e.isDirectory ? 0 : e.size), 0);
  const summary = document.createElement('div');
  summary.className = 'info-multi';
  summary.textContent = `${entries.length}`;
  return [
    summary,
    heading(`${entries.length} items selected`, folders ? `${folders} folder${folders === 1 ? '' : 's'}` : 'Files'),
    detailList([row('Files size', formatSize(bytes)), row('Where', state.path)]),
  ];
};

const render = async () => {
  if (!state.infoOpen || !state.path) return;
  const selected = [...state.selected];
  // Nothing selected shows the current folder, like Finder's Get Info on the window.
  const key = selected.length > 1 ? `multi:${selected.sort().join('\n')}` : selected[0] ?? state.path;
  if (key === renderedKey) return;
  renderedKey = key;
  const token = ++renderToken;

  if (selected.length > 1) {
    el.infoBody.replaceChildren(...multiView(selected.map((p) => state.byPath.get(p)).filter(Boolean)));
    return;
  }
  try {
    const info = await api.info(key);
    if (token === renderToken) el.infoBody.replaceChildren(...singleView(info));
  } catch (err) {
    if (token !== renderToken) return;
    const message = document.createElement('p');
    message.className = 'info-error';
    message.textContent = `No information available: ${err.message}`;
    el.infoBody.replaceChildren(message);
  }
};

const apply = () => {
  el.infoPanel.hidden = !state.infoOpen;
  syncPanelResizers();
  el.infoButton.classList.toggle('active', state.infoOpen);
  localStorage.setItem(STORAGE_KEYS.infoOpen, String(state.infoOpen));
  renderedKey = null;
  render();
};

export const setInfoOpen = (open) => {
  state.infoOpen = open;
  apply();
};

export const toggleInfo = () => setInfoOpen(!state.infoOpen);

export const initInfoPanel = () => {
  el.infoButton.addEventListener('click', toggleInfo);
  el.infoClose.addEventListener('click', () => setInfoOpen(false));
  on('list-rendered', () => {
    renderedKey = null;
  });
  on('selection-changed', render);
  apply();
};
