import { STORAGE_KEYS } from '../config.js';

export const SEARCH_FLAGS = ['files', 'folders', 'hiddenFiles', 'hiddenFolders', 'caseSensitive', 'deep'];
const MODES = ['contains', 'exact', 'startsWith', 'endsWith', 'notContains', 'wildcard', 'regex'];

export const hasSearchCriteria = ({ query, extensions }) => Boolean(query.trim() || extensions.length);

export const canSaveSearch = (options) => hasSearchCriteria(options)
  && (options.files || (options.folders && !options.extensions.length));

const isSmartFolder = (item) => {
  const options = item?.options;
  return typeof item?.id === 'string'
    && typeof item.name === 'string' && Boolean(item.name.trim())
    && typeof item.root === 'string' && item.root.startsWith('/')
    && typeof options?.query === 'string' && MODES.includes(options.mode)
    && SEARCH_FLAGS.every((flag) => typeof options[flag] === 'boolean')
    && Array.isArray(options.extensions) && options.extensions.every((ext) => typeof ext === 'string')
    && canSaveSearch(options);
};

export const readSmartFolders = (storage = localStorage) => {
  const folders = JSON.parse(storage.getItem(STORAGE_KEYS.smartFolders) ?? '[]');
  if (!Array.isArray(folders) || !folders.every(isSmartFolder)) {
    throw new Error('Stored Smart Folders are invalid.');
  }
  return folders;
};

export const writeSmartFolders = (folders, storage = localStorage) => {
  if (!folders.every(isSmartFolder)) throw new Error('A Smart Folder needs a name, folder and valid search filters.');
  storage.setItem(STORAGE_KEYS.smartFolders, JSON.stringify(folders));
};
