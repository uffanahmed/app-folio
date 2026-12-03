import { state } from '../state.js';
import { clearSelection, moveSelection, selectOnly } from '../selection.js';
import { openSelected, runAction } from '../actions.js';
import { navigate } from '../navigation.js';
import { parentOf } from '../utils/format.js';
import { isQuickLookOpen, closeQuickLook, toggleQuickLook } from '../ui/quick-look.js';
import { cycleTab } from '../ui/tabs.js';
import { tabsEnabled } from '../settings.js';

const isTypingTarget = (target) =>
  ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || target?.isContentEditable === true;

const ARROW_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

const selectFirst = () => {
  if (state.entries.length) moveSelection('Home');
};

// In column view Left goes up a level (keeping the folder we came from selected) and Right opens the selected folder.
const handleColumnArrow = async (key) => {
  if (key === 'ArrowLeft') {
    const from = state.path;
    const parent = parentOf(from);
    if (parent === from) return;
    await navigate(parent);
    selectOnly(from);
    return;
  }
  const entry = state.selected.size === 1 ? state.byPath.get([...state.selected][0]) : null;
  if (!entry?.isDirectory) return;
  await navigate(entry.path);
  selectFirst();
};

// Menu accelerators handle Cmd+C/X/V/A/R/N and the rest. These keys have no menu item.
export const initKeyboard = () => {
  document.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;

    if (isQuickLookOpen() && (e.key === 'Escape' || e.key === ' ')) {
      e.preventDefault();
      closeQuickLook();
      return;
    }
    if (e.key === ' ' && !mod && !e.altKey && (e.target === document.body || e.target.closest?.('#file-list'))) {
      e.preventDefault();
      toggleQuickLook();
    } else if (mod && e.shiftKey && (e.code === 'BracketLeft' || e.code === 'BracketRight') && tabsEnabled()) {
      e.preventDefault();
      cycleTab(e.code === 'BracketLeft' ? -1 : 1);
    } else if (state.viewMode === 'columns' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !mod && !e.altKey) {
      e.preventDefault();
      handleColumnArrow(e.key);
    } else if (ARROW_KEYS.includes(e.key) && !mod && !e.altKey) {
      e.preventDefault();
      moveSelection(e.key, { extend: e.shiftKey });
    } else if (e.key === 'ArrowDown' && mod) {
      e.preventDefault();
      openSelected();
    } else if (e.key === 'Enter' && !mod && e.target === document.body) {
      e.preventDefault();
      openSelected();
    } else if (e.key === 'F2' || (e.key === 'Enter' && mod)) {
      e.preventDefault();
      runAction('rename');
    } else if (e.key === 'Backspace' && mod) {
      e.preventDefault();
      runAction('trash');
    } else if (e.key.toLowerCase() === 'd' && mod && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      runAction('duplicate');
    } else if (e.key === 'Escape') {
      clearSelection();
    }
  });
};
