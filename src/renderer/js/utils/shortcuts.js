// Shortcut strings look like "Mod+Shift+BracketRight". Mod is Cmd on macOS and Ctrl elsewhere.
export const SHORTCUT_ACTIONS = [
  { id: 'goUp', label: 'Enclosing folder', defaults: ['Backspace'], listOnly: true },
  { id: 'openSelected', label: 'Open selected item', defaults: ['Enter', 'Mod+ArrowDown'], listOnly: true },
  { id: 'quickLook', label: 'Quick Look preview', defaults: ['Space'], listOnly: true },
  { id: 'rename', label: 'Rename', defaults: ['F2', 'Mod+Enter'] },
  { id: 'trash', label: 'Move to Trash', defaults: ['Mod+Backspace'] },
  { id: 'duplicate', label: 'Duplicate', defaults: ['Mod+D'] },
  { id: 'clearSelection', label: 'Clear selection', defaults: ['Escape'] },
  { id: 'nextTab', label: 'Next tab', defaults: ['Mod+Shift+BracketRight'] },
  { id: 'previousTab', label: 'Previous tab', defaults: ['Mod+Shift+BracketLeft'] },
];

const LETTERS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));
const DIGITS = Array.from({ length: 10 }, (_, i) => String(i));
const FUNCTION_KEYS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`);
const NAMED_KEYS = [
  'Space', 'Enter', 'Backspace', 'Delete', 'Escape', 'Tab', 'Home', 'End', 'PageUp', 'PageDown',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'BracketLeft', 'BracketRight', 'Backslash',
  'Comma', 'Period', 'Slash', 'Minus', 'Equal', 'Semicolon', 'Quote', 'Backquote',
];

// Keys are matched by their physical code, so Shift+[ still reads as BracketLeft.
const KEY_LOOKUP = new Map([...LETTERS, ...DIGITS, ...FUNCTION_KEYS, ...NAMED_KEYS].map((name) => [name.toLowerCase(), name]));

const MODIFIER_LOOKUP = new Map([['mod', 'Mod'], ['alt', 'Alt'], ['shift', 'Shift']]);
const MODIFIER_ORDER = ['Mod', 'Alt', 'Shift'];

const KEY_SYMBOLS = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backspace: '⌫', Delete: '⌦',
  Enter: '↩', Escape: 'Esc', Tab: '⇥', Space: 'Space', BracketLeft: '[', BracketRight: ']',
};

export const isMacPlatform = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// Returns the canonical form ("Mod+Alt+Shift+Key") or null when the string is not a valid shortcut.
export const normalizeCombo = (combo) => {
  if (typeof combo !== 'string') return null;
  const parts = combo.split('+').map((part) => part.trim());
  const key = KEY_LOOKUP.get(parts.pop().toLowerCase());
  if (!key) return null;
  const modifiers = new Set();
  for (const part of parts) {
    const modifier = MODIFIER_LOOKUP.get(part.toLowerCase());
    if (!modifier) return null;
    modifiers.add(modifier);
  }
  return [...MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier)), key].join('+');
};

const keyFromEvent = (event) => {
  const { code } = event;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (code === 'NumpadEnter') return 'Enter';
  return KEY_LOOKUP.get(code?.toLowerCase()) ?? null;
};

// Returns null for a lone modifier press or for a key combined with the wrong modifier (e.g. Ctrl on macOS).
export const comboFromEvent = (event, mac = isMacPlatform()) => {
  const key = keyFromEvent(event);
  if (!key) return null;
  if (mac ? event.ctrlKey : event.metaKey) return null;
  const parts = [];
  if (mac ? event.metaKey : event.ctrlKey) parts.push('Mod');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(key);
  return parts.join('+');
};

export const matchesShortcut = (event, combos, mac = isMacPlatform()) => {
  const pressed = comboFromEvent(event, mac);
  return Boolean(pressed) && combos.some((combo) => normalizeCombo(combo) === pressed);
};

export const formatCombo = (combo, mac = isMacPlatform()) => {
  const labels = normalizeCombo(combo)?.split('+').map((part) => {
    if (part === 'Mod') return mac ? '⌘' : 'Ctrl';
    if (part === 'Alt') return mac ? '⌥' : 'Alt';
    if (part === 'Shift') return mac ? '⇧' : 'Shift';
    return KEY_SYMBOLS[part] ?? part;
  });
  return labels ? labels.join(mac ? '' : ' + ') : combo;
};
