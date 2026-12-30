import { api } from './api.js';
import { state } from './state.js';
import { navigate, load } from './navigation.js';
import { selectOnly, selectAll } from './selection.js';
import { startRename } from './ui/rename.js';
import { setStatus, showError } from './ui/status.js';
import { openTab, getTabPath, tabLabel } from './ui/tabs.js';
import { setInfoOpen } from './ui/info-panel.js';
import { tabsEnabled } from './settings.js';

const plural = (count) => `${count} item${count === 1 ? '' : 's'}`;

const reportResult = ({ count, errors }, verb) => {
  if (errors.length) {
    setStatus(`${verb} ${plural(count)}; ${errors.length} failed: ${errors[0].message}`, true);
  } else if (count) {
    setStatus(`${verb} ${plural(count)}`);
  }
};

export const activate = async (entry) => {
  if (!entry) return;
  if (entry.isDirectory) {
    navigate(entry.path);
  } else {
    const error = await api.open(entry.path);
    if (error) showError(`Could not open "${entry.name}": ${error}`);
  }
};

export const openSelected = () => {
  if (state.selected.size === 1) activate(state.byPath.get([...state.selected][0]));
};

// Space opens the selection in the native macOS Quick Look window, like Finder.
export const previewSelected = async () => {
  if (!state.selected.size) return;
  const error = await api.quickLook([...state.selected]);
  if (error) setStatus(error, true);
};

export const newFolder = async () => {
  try {
    const created = await api.mkdir(state.path);
    await load(state.path);
    selectOnly(created);
    startRename(created);
  } catch (err) {
    setStatus(`Could not create folder: ${err.message}`, true);
  }
};

// Shared by context menu, Edit/keyboard shortcuts, and menu items.
const transferToTab = async (paths, tabId, mode) => {
  const destination = getTabPath(tabId);
  if (!paths.length || !destination) return;
  const result = await api.transfer(paths, destination, mode);
  await load(state.path);
  const verb = mode === 'move' ? 'Moved' : 'Copied';
  const summary = result.count
    ? `${verb} ${plural(result.count)} to ${tabLabel(destination)}`
    : 'No items were transferred';
  setStatus(result.errors.length ? `${summary}; ${result.errors.length} failed: ${result.errors[0].message}` : summary, result.errors.length > 0);
};

export const runAction = async (
  action,
  { paths = [...state.selected], pasteTarget = state.path, openInTabPath = null, tabId = null } = {},
) => {
  const entries = paths.map((p) => state.byPath.get(p)).filter(Boolean);
  try {
    switch (action) {
      case 'moveToTab':
        return await transferToTab(paths, tabId, 'move');
      case 'copyToTab':
        return await transferToTab(paths, tabId, 'copy');
      case 'open':
        if (entries.length === 1) return activate(entries[0]);
        for (const entry of entries.filter((e) => !e.isDirectory)) {
          const error = await api.open(entry.path);
          if (error) showError(`Could not open "${entry.name}": ${error}`);
        }
        return;
      case 'openInNewTab': {
        const target = openInTabPath ?? paths[0];
        if (target && tabsEnabled()) return openTab(target);
        return undefined;
      }
      case 'info':
        return setInfoOpen(true);
      case 'reveal':
        for (const p of paths.length ? paths : [state.path]) await api.reveal(p);
        return undefined;
      case 'cut':
      case 'copy':
        if (!paths.length) return;
        await api.setClipboard(action, paths);
        setStatus(`${action === 'cut' ? 'Cut' : 'Copied'} ${plural(paths.length)}`);
        return;
      case 'paste': {
        const result = await api.paste(pasteTarget);
        await load(state.path);
        return reportResult(result, 'Moved or copied');
      }
      case 'duplicate': {
        if (!paths.length) return;
        const result = await api.duplicate(paths);
        await load(state.path);
        return reportResult(result, 'Duplicated');
      }
      case 'rename':
        if (paths.length === 1) startRename(paths[0]);
        return;
      case 'bulkRename':
        return await api.openBulkRename(paths, state.path, state.showHidden);
      case 'trash': {
        if (!paths.length) return;
        const errors = [];
        for (const p of paths) {
          try {
            await api.trash(p);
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
