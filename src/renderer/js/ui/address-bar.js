import { el } from '../dom.js';
import { api } from '../api.js';
import { state } from '../state.js';
import { navigate } from '../navigation.js';
import { setStatus } from './status.js';
import { renderBreadcrumb } from './breadcrumb.js';
import { initCrumbMenu } from './crumb-menu.js';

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

const isEditing = () => el.pathbar.classList.contains('editing');

export const startEditing = () => {
  if (isEditing()) return;
  el.pathbar.classList.add('editing');
  el.breadcrumb.hidden = true;
  el.addressForm.hidden = false;
  el.address.value = state.path;
  el.address.focus();
  el.address.select();
};

// Idempotent: blurring a focused input that gets hidden also triggers this.
export const stopEditing = () => {
  if (!isEditing()) return;
  el.pathbar.classList.remove('editing');
  el.addressForm.hidden = true;
  el.breadcrumb.hidden = false;
  el.address.classList.remove('invalid');
  renderBreadcrumb();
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
      stopEditing();
      navigate(target.replace(/(.)\/+$/, '$1'));
    } catch {
      rejectAddress(input, 'folder does not exist');
    }
  });

  el.address.addEventListener('input', () => el.address.classList.remove('invalid'));
  el.address.addEventListener('blur', stopEditing);
  el.address.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    el.address.value = state.path;
    stopEditing();
  });

  el.breadcrumb.addEventListener('click', (e) => {
    const crumb = e.target.closest('.crumb');
    if (!crumb || crumb.classList.contains('current') || crumb.dataset.path === state.path) return;
    navigate(crumb.dataset.path);
  });
  initCrumbMenu(navigate);
};
