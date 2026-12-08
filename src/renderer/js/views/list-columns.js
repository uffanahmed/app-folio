import { formatDate, formatSize, parentOf } from '../utils/format.js';
import { kindLabel } from './large-preview.js';

const STORAGE_KEY = 'appfolio.listColumns';
const WIDTHS_KEY = 'appfolio.listColumnWidths';
const MIN_WIDTH = 50;
const MIN_NAME_WIDTH = 120;
const DEFAULT_VISIBLE = ['modified', 'created', 'size', 'kind'];
const DATE_WIDTH = 'minmax(90px, 170px)';

// Every column the list view can show, in display order. Name is always shown.
export const LIST_COLUMNS = [
  { id: 'name', label: 'Name', sortKey: 'name', locked: true, width: 'minmax(160px, 1fr)' },
  { id: 'modified', label: 'Date Modified', sortKey: 'modifiedMs', width: DATE_WIDTH, value: (e) => formatDate(e.modifiedMs) },
  { id: 'created', label: 'Date Created', sortKey: 'createdMs', width: DATE_WIDTH, value: (e) => formatDate(e.createdMs) },
  { id: 'accessed', label: 'Date Last Opened', sortKey: 'accessedMs', width: DATE_WIDTH, value: (e) => formatDate(e.accessedMs) },
  { id: 'size', label: 'Size', sortKey: 'size', width: 'minmax(56px, 90px)', value: (e) => (e.isDirectory ? '--' : formatSize(e.size)) },
  { id: 'kind', label: 'Kind', sortKey: 'extension', width: 'minmax(70px, 140px)', value: kindLabel },
  { id: 'extension', label: 'Extension', sortKey: 'extension', width: 'minmax(50px, 80px)', value: (e) => (e.extension ? `.${e.extension}` : '--') },
  { id: 'location', label: 'Location', sortKey: 'path', width: 'minmax(120px, 1fr)', value: (e) => parentOf(e.path) },
];

const readVisible = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(stored)) return new Set(stored);
  } catch {
    // Fall through to the defaults.
  }
  return new Set(DEFAULT_VISIBLE);
};

let visible = readVisible();

const readWidths = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(WIDTHS_KEY));
    if (stored && typeof stored === 'object') return stored;
  } catch {
    // Fall through to no custom widths.
  }
  return {};
};

let widths = readWidths();

export const isListColumnVisible = (id) => id === 'name' || visible.has(id);

export const visibleListColumns = () => LIST_COLUMNS.filter((column) => isListColumnVisible(column.id));

export const setListColumnVisible = (id, show) => {
  const column = LIST_COLUMNS.find((item) => item.id === id);
  if (!column || column.locked) return;
  if (show) visible.add(id);
  else visible.delete(id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...visible]));
};

export const resetListColumnVisibility = () => {
  visible = new Set(DEFAULT_VISIBLE);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...visible]));
};

export const isListColumnSelectionDefault = () => {
  const current = visibleListColumns().map((column) => column.id).join(',');
  const defaults = LIST_COLUMNS.filter((column) => column.id === 'name' || DEFAULT_VISIBLE.includes(column.id))
    .map((column) => column.id)
    .join(',');
  return current === defaults;
};

const minWidthOf = (id) => (id === 'name' ? MIN_NAME_WIDTH : MIN_WIDTH);

// Resized columns get a fixed pixel width; the rest keep their flexible default.
export const setListColumnWidth = (id, px, { persist = true } = {}) => {
  widths[id] = Math.max(minWidthOf(id), Math.round(px));
  if (persist) localStorage.setItem(WIDTHS_KEY, JSON.stringify(widths));
};

export const resetListColumnWidth = (id) => {
  if (id) delete widths[id];
  else widths = {};
  localStorage.setItem(WIDTHS_KEY, JSON.stringify(widths));
};

export const hasCustomListColumnWidths = () => Object.keys(widths).length > 0;

// Shared by the header and every row so the cells line up.
export const listGridTemplate = () => visibleListColumns()
  .map((column) => (Number.isFinite(widths[column.id]) ? `${widths[column.id]}px` : column.width))
  .join(' ');
