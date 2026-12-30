const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Escape closes the bulk rename window', async (t) => {
  const previous = { document: global.document, window: global.window, fetch: global.fetch };
  t.after(() => {
    global.document = previous.document;
    global.window = previous.window;
    global.fetch = previous.fetch;
  });

  const document = new EventTarget();
  const elements = new Map();
  document.getElementById = (id) => {
    if (!elements.has(id)) elements.set(id, new EventTarget());
    return elements.get(id);
  };
  let closed = 0;
  global.document = document;
  global.window = {
    close: () => { closed += 1; },
    folio: {
      onBulkRenameProgress: () => {},
      getSettings: () => new Promise(() => {}),
    },
  };
  global.fetch = async () => ({ ok: false, status: 404 });

  await import('../src/renderer/js/bulk-rename-page.js');
  const keydown = (key) => {
    const event = new Event('keydown');
    Object.defineProperty(event, 'key', { value: key });
    document.dispatchEvent(event);
  };
  keydown('Enter');
  assert.equal(closed, 0);
  keydown('Escape');
  assert.equal(closed, 1);
});
