import { clearSelection, moveSelection } from '../selection.js';
import { openSelected, runAction } from '../actions.js';
import { isQuickLookOpen, closeQuickLook, toggleQuickLook, refreshQuickLook } from '../ui/quick-look.js';

const isTypingTarget = (target) =>
  ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || target?.isContentEditable === true;

const ARROW_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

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
    } else if (ARROW_KEYS.includes(e.key) && !mod && !e.altKey) {
      e.preventDefault();
      moveSelection(e.key, { extend: e.shiftKey });
      refreshQuickLook();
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
