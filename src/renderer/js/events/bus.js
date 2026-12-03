// Decouples "something changed" from the panels that react to it.
// Events: 'list-rendered' (folder contents or view redrawn), 'selection-changed'.
const target = new EventTarget();

export const emit = (name, detail) => target.dispatchEvent(new CustomEvent(name, { detail }));

export const on = (name, listener) => target.addEventListener(name, (event) => listener(event.detail));
