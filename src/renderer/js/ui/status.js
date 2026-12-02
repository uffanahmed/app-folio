import { el } from '../dom.js';
import { state } from '../state.js';
import { formatSize } from '../utils/format.js';

export const setStatus = (text, isError = false) => {
  el.status.textContent = text;
  el.status.classList.toggle('status-error', isError);
};

export const showError = (message) => {
  el.error.textContent = message;
  el.error.hidden = !message;
};

export const updateStatusBar = () => {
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
