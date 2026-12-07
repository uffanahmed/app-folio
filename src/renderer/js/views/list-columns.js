import { formatDate, formatSize, parentOf } from '../utils/format.js';
import { kindLabel } from './large-preview.js';

const STORAGE_KEY = 'appfolio.listColumns';
const DEFAULT_VISIBLE = ['modified', 'size'];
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

export const isListColumnVisible = (id) => id === 'name' || visible.has(id);

export const visibleListColumns = () => LIST_COLUMNS.filter((column) => isListColumnVisible(column.id));

export const setListColumnVisible = (id, show) => {
  const column = LIST_COLUMNS.find((item) => item.id === id);
  if (!column || column.locked) return;
  if (show) visible.add(id);
  else visible.delete(id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...visible]));
};

// Shared by the header and every row so the cells line up.
export const listGridTemplate = () => visibleListColumns().map((column) => column.width).join(' ');
