import { state } from '../state.js';
import { clearSelection } from '../selection.js';
import { openSelected, runAction } from '../actions.js';

const isTypingTarget = (target) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName);

// Menu accelerators handle Cmd+C/X/V/A/R/N and the rest. These keys have no menu item.
export const initKeyboard = () => {
  document.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Enter' && !mod && e.target === document.body) {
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
