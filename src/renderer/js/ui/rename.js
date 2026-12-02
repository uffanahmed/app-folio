import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { load } from '../navigation.js';
import { setStatus } from './status.js';

// Inline rename: swaps the name label for an input, then commits on Enter/blur or cancels on Escape.
export const startRename = (targetPath) => {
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
      await api.rename(targetPath, newName);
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
