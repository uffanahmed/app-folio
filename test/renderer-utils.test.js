const { test } = require('node:test');
const assert = require('node:assert/strict');

// The renderer modules are ES modules, so load them with dynamic import.
const loadRenderer = async () => ({
  format: await import('../src/renderer/js/utils/format.js'),
  sort: await import('../src/renderer/js/utils/sort.js'),
});

test('parentOf climbs one level and stops at root', async () => {
  const { parentOf } = (await loadRenderer()).format;
  assert.equal(parentOf('/Users/me/docs'), '/Users/me');
  assert.equal(parentOf('/Users/me/docs/'), '/Users/me');
  assert.equal(parentOf('/Users'), '/');
  assert.equal(parentOf('/'), '/');
});

test('formatSize picks a readable unit', async () => {
  const { formatSize } = (await loadRenderer()).format;
  assert.equal(formatSize(0), '--');
  assert.equal(formatSize(512), '512 B');
  assert.equal(formatSize(1536), '1.5 KB');
});

test('sortEntries keeps folders first and sorts names naturally', async () => {
  const { sortEntries } = (await loadRenderer()).sort;
  const entries = [
    { name: 'file10.txt', isDirectory: false },
    { name: 'docs', isDirectory: true },
    { name: 'file2.txt', isDirectory: false },
  ];
  const names = sortEntries(entries, { key: 'name', desc: false }).map((e) => e.name);
  assert.deepEqual(names, ['docs', 'file2.txt', 'file10.txt']);
});

test('ancestorDirs lists the column chain from the root down to the parent', async () => {
  const { ancestorDirs, isInside } = (await loadRenderer()).format;
  assert.deepEqual(ancestorDirs('/Users/me/docs/a', '/Users/me'), ['/Users/me', '/Users/me/docs']);
  assert.deepEqual(ancestorDirs('/Users/me', '/Users/me'), []);
  assert.deepEqual(ancestorDirs('/Users', '/'), ['/']);
  assert.equal(isInside('/Users/me/docs', '/Users/me'), true);
  assert.equal(isInside('/Users/meow', '/Users/me'), false);
  assert.equal(isInside('/Users', '/'), true);
});

test('resolveIconPath prefers specific icons, then generic, then the default set', async () => {
  const { resolveIconPath, pickIconSet } = await import('../src/renderer/js/utils/icon-resolver.js');
  const fallback = { id: 'd', isDefault: true, icons: { folder: '/d/folder.svg', file: '/d/file.svg', png: '/d/png.svg' } };
  const active = { id: 'a', icons: { 'folder:downloads': '/a/dl.png', js: '/a/js.ico', file: '/a/file.png' } };
  const dir = (name) => ({ name, isDirectory: true });
  const file = (name) => ({ name, isDirectory: false, extension: name.includes('.') ? name.split('.').pop() : '' });

  assert.equal(resolveIconPath(dir('Downloads'), active, fallback), '/a/dl.png');
  assert.equal(resolveIconPath(dir('Work'), active, fallback), '/d/folder.svg');
  assert.equal(resolveIconPath(file('app.js'), active, fallback), '/a/js.ico');
  assert.equal(resolveIconPath(file('photo.png'), active, fallback), '/a/file.png');
  assert.equal(resolveIconPath(file('Makefile'), { icons: {} }, { icons: {} }), null);

  assert.equal(pickIconSet([fallback, active], 'a'), active);
  assert.equal(pickIconSet([active, fallback], 'missing'), fallback);
  assert.equal(pickIconSet([], null), null);
});

test('clampPanelWidth enforces minimum and maximum panel widths', async () => {
  const { clampPanelWidth } = await import('../src/renderer/js/utils/panel-width.js');
  assert.equal(clampPanelWidth(120, 176, 360), 176);
  assert.equal(clampPanelWidth(240, 176, 360), 240);
  assert.equal(clampPanelWidth(500, 176, 360), 360);
});
