import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { navigate } from '../navigation.js';
import { setStatus } from './status.js';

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

export const initAddressBar = () => {
  el.addressForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = el.address.value.trim();
    const target = expandPath(input);
    el.address.classList.remove('invalid');

    if (!target.startsWith('/')) return rejectAddress(input, 'enter an absolute path');
    try {
      const stat = await api.stat(target);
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
};
