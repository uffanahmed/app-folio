import { state } from '../state.js';
import { clearSelection, moveSelection, selectOnly } from '../selection.js';
import { openSelected, previewSelected, runAction } from '../actions.js';
import { goUp, navigate } from '../navigation.js';
import { parentOf } from '../utils/format.js';
import { cycleTab } from '../ui/tabs.js';
import { shortcutsFor, tabsEnabled } from '../settings.js';
import { SHORTCUT_ACTIONS, matchesShortcut } from '../utils/shortcuts.js';

const isTypingTarget = (target) =>
  ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || target?.isContentEditable === true;

// Bare keys like Enter and Space only act on the file list, so they keep their normal behavior on buttons and dialogs.
const isListTarget = (target) => target === document.body || Boolean(target?.closest?.('#file-list'));

const ARROW_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

const SHORTCUT_HANDLERS = {
  goUp: () => goUp(),
  openSelected: () => openSelected(),
  quickLook: () => previewSelected(),
  rename: () => runAction('rename'),
  trash: () => runAction('trash'),
  duplicate: () => runAction('duplicate'),
  clearSelection: () => clearSelection(),
  nextTab: () => tabsEnabled() && cycleTab(1),
  previousTab: () => tabsEnabled() && cycleTab(-1),
};

const LIST_ONLY_ACTIONS = new Set(SHORTCUT_ACTIONS.filter((action) => action.listOnly).map((action) => action.id));

const runShortcut = (event) => {
  for (const action of SHORTCUT_ACTIONS) {
    const combos = shortcutsFor(action.id);
    if (!matchesShortcut(event, combos)) continue;
    if (LIST_ONLY_ACTIONS.has(action.id) && !isListTarget(event.target)) continue;
    event.preventDefault();
    SHORTCUT_HANDLERS[action.id]();
    return true;
  }
  return false;
};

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

// Menu accelerators handle Cmd+C/X/V/A/R/N and the rest. Shortcuts here come from the Keyboard settings.
export const initKeyboard = () => {
  document.addEventListener('keydown', (e) => {
    if (isTypingTarget(e.target) || e.target.closest?.('#split-pane, .workspace-dialog, .workspace-tools')) return;
    const mod = e.metaKey || e.ctrlKey;

    if (runShortcut(e)) {
      return;
    }
    if (state.viewMode === 'columns' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !mod && !e.altKey) {
      e.preventDefault();
      handleColumnArrow(e.key);
    } else if (ARROW_KEYS.includes(e.key) && !mod && !e.altKey) {
      e.preventDefault();
      moveSelection(e.key, { extend: e.shiftKey });
    }
  });
};
