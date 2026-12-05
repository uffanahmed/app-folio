// Decouples "something changed" from the panels that react to it.
// Events: 'list-rendered', 'columns-layout-ready', and 'selection-changed'.
const target = new EventTarget();

export const emit = (name, detail) => target.dispatchEvent(new CustomEvent(name, { detail }));

export const on = (name, listener) => {
  const handler = (event) => listener(event.detail);
  target.addEventListener(name, handler);
  return () => target.removeEventListener(name, handler);
};

export const once = (name, listener) => {
  let removeListener;
  removeListener = on(name, (detail) => {
    removeListener();
    listener(detail);
  });
  return removeListener;
};
