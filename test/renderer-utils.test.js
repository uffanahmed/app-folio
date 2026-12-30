const { test } = require('node:test');
const assert = require('node:assert/strict');

// The renderer modules are ES modules, so load them with dynamic import.
const loadRenderer = async () => ({
  format: await import('../src/renderer/js/utils/format.js'),
  sort: await import('../src/renderer/js/utils/sort.js'),
  shortcuts: await import('../src/renderer/js/utils/shortcuts.js'),
});

test('parentOf climbs one level and stops at root', async () => {
  const { parentOf } = (await loadRenderer()).format;
  assert.equal(parentOf('/Users/me/docs'), '/Users/me');
  assert.equal(parentOf('/Users/me/docs/'), '/Users/me');
  assert.equal(parentOf('/Users'), '/');
  assert.equal(parentOf('/'), '/');
});

test('right-pane tabs keep independent selections and discard forward history only on a new visit', async () => {
  const { createPaneTab, panePath, recordPanePath } = await import('../src/renderer/js/utils/pane-history.js');
  const first = createPaneTab('/first');
  const second = createPaneTab('/second');
  first.selected.add('/first/file.txt');
  assert.equal(second.selected.size, 0);
  recordPanePath(first, '/first/inside');
  recordPanePath(first, '/first', 0);
  recordPanePath(first, '/first');
  assert.deepEqual(first.history, ['/first', '/first/inside']);
  recordPanePath(first, '/first/new');
  assert.deepEqual(first.history, ['/first', '/first/new']);
  assert.equal(panePath(first), '/first/new');
  assert.equal(panePath(second), '/second');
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

test('sortEntries tolerates missing values and empty string keys', async () => {
  const { sortEntries } = (await loadRenderer()).sort;
  const entries = [
    { name: 'b', isDirectory: false, extension: 'txt', accessedMs: 20 },
    { name: 'a', isDirectory: false, extension: '' },
    { name: 'c', isDirectory: false, extension: 'md', accessedMs: 10 },
  ];
  assert.deepEqual(sortEntries(entries, { key: 'accessedMs', desc: false }).map((e) => e.name), ['a', 'c', 'b']);
  assert.deepEqual(sortEntries(entries, { key: 'extension', desc: false }).map((e) => e.name), ['a', 'c', 'b']);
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

test('zoom steps follow the requested view and thumbnail-size progression', async () => {
  const { createZoomSteps, nextZoomStep } = await import('../src/renderer/js/utils/zoom-steps.js');
  const steps = createZoomSteps(
    ['columns', 'list', 'thumbnails', 'gallery'],
    [64, 96, 128, 192, 256],
  );
  assert.deepEqual(steps, [
    { mode: 'columns' },
    { mode: 'list' },
    { mode: 'thumbnails', size: 64 },
    { mode: 'thumbnails', size: 96 },
    { mode: 'thumbnails', size: 128 },
    { mode: 'thumbnails', size: 192 },
    { mode: 'thumbnails', size: 256 },
    { mode: 'gallery' },
  ]);
  assert.deepEqual(nextZoomStep(steps, 'columns', 128, 1), { mode: 'list' });
  assert.deepEqual(nextZoomStep(steps, 'list', 128, 1), { mode: 'thumbnails', size: 64 });
  assert.deepEqual(nextZoomStep(steps, 'thumbnails', 64, -1), { mode: 'list' });
  assert.deepEqual(nextZoomStep(steps, 'thumbnails', 256, 1), { mode: 'gallery' });
  assert.equal(nextZoomStep(steps, 'columns', 64, -1), null);
  assert.equal(nextZoomStep(steps, 'gallery', 256, 1), null);
});

test('zoom progression skips disabled views and maps Icon view to adjacent modes', async () => {
  const { createZoomSteps, nextZoomStep } = await import('../src/renderer/js/utils/zoom-steps.js');
  const steps = createZoomSteps(['list', 'thumbnails', 'gallery'], [64, 96]);
  assert.deepEqual(nextZoomStep(steps, 'columns', 128, 1), { mode: 'list' });
  assert.deepEqual(nextZoomStep(steps, 'icons', 128, 1), { mode: 'thumbnails', size: 64 });
  assert.deepEqual(nextZoomStep(steps, 'icons', 128, -1), { mode: 'list' });
});

test('zoom layout keyframes move items and scale items only between grid modes', async () => {
  const { createItemKeyframes } = await import('../src/renderer/js/ui/zoom-transition.js');
  const from = { left: 10, top: 20, width: 120, height: 40 };
  const to = { left: 130, top: 80, width: 60, height: 80 };

  assert.deepEqual(createItemKeyframes(from, to), [
    { transformOrigin: 'top left', transform: 'translate(-120px, -60px) scale(1, 1)' },
    { transformOrigin: 'top left', transform: 'translate(0, 0) scale(1, 1)' },
  ]);
  assert.deepEqual(createItemKeyframes(from, to, true), [
    { transformOrigin: 'top left', transform: 'translate(-120px, -60px) scale(2, 0.5)' },
    { transformOrigin: 'top left', transform: 'translate(0, 0) scale(1, 1)' },
  ]);
  assert.equal(createItemKeyframes(from, from), null);
});

test('arrangeEntries groups by type and orders groups', async () => {
  const { arrangeEntries } = (await loadRenderer()).sort;
  const entries = [
    { name: 'b.txt', extension: '.txt', isDirectory: false, size: 10 },
    { name: 'a.png', extension: '.png', isDirectory: false, size: 5 },
    { name: 'docs', extension: '', isDirectory: true, size: 0 },
  ];
  const opts = { key: 'name', desc: false, groupKey: 'type' };
  assert.deepEqual(arrangeEntries(entries, opts).map((g) => g.label), ['Folders', 'PNG files', 'TXT files']);
  assert.deepEqual(arrangeEntries(entries, { ...opts, groupDesc: true }).map((g) => g.label), ['TXT files', 'PNG files', 'Folders']);
  assert.equal(arrangeEntries(entries, { key: 'name', desc: false })[0].label, null);
});

test('arrangeEntries buckets by modified date', async () => {
  const { arrangeEntries } = (await loadRenderer()).sort;
  const now = new Date(2024, 5, 15, 12).getTime();
  const entries = [
    { name: 'old', isDirectory: false, modifiedMs: now - 90 * 86400000 },
    { name: 'new', isDirectory: false, modifiedMs: now - 1000 },
  ];
  const groups = arrangeEntries(entries, { key: 'name', desc: false, groupKey: 'modified' }, now);
  assert.deepEqual(groups.map((g) => g.label), ['Earlier', 'Today']);
});

test('isMediaFolder needs at least 80% pictures or videos among files', async () => {
  const { isMediaFolder } = await import('../src/renderer/js/utils/media.js');
  const file = (name) => ({ name, isDirectory: false });
  const media = ['a.jpg', 'b.png', 'c.mp4', 'd.mov'].map(file);
  assert.equal(isMediaFolder([...media, file('notes.txt')]), true);
  assert.equal(isMediaFolder([...media, file('x.txt'), file('y.txt')]), false);
  assert.equal(isMediaFolder([{ name: 'sub', isDirectory: true }]), false);
});

test('shortcut combos normalize, match physical keys and reject the wrong modifier', async () => {
  const { normalizeCombo, comboFromEvent, matchesShortcut, formatCombo } = (await loadRenderer()).shortcuts;
  const key = (code, mods = {}) => ({ code, key: code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });

  assert.equal(normalizeCombo('shift+mod+BracketRight'), 'Mod+Shift+BracketRight');
  assert.equal(normalizeCombo('Mod+Nope'), null);

  // Shift+[ is still matched by its physical key, not the produced character.
  assert.equal(comboFromEvent(key('BracketLeft', { metaKey: true, shiftKey: true }), true), 'Mod+Shift+BracketLeft');
  assert.equal(comboFromEvent(key('ShiftLeft', { shiftKey: true }), true), null);
  assert.equal(comboFromEvent(key('KeyX', { ctrlKey: true }), true), null);
  assert.equal(comboFromEvent(key('KeyX', { ctrlKey: true }), false), 'Mod+X');
  assert.equal(comboFromEvent(key('NumpadEnter'), true), 'Enter');

  assert.equal(matchesShortcut(key('Backspace'), ['Backspace'], true), true);
  assert.equal(matchesShortcut(key('Backspace', { metaKey: true }), ['Backspace'], true), false);
  assert.equal(formatCombo('Mod+Shift+BracketRight', true), '⌘⇧]');
});


test('rectsIntersect ignores touching edges and catches overlap and containment', async () => {
  const { rectsIntersect, normalizeRect } = await import('../src/renderer/js/utils/geometry.js');
  const box = { left: 0, top: 0, right: 10, bottom: 10 };
  assert.equal(rectsIntersect(box, { left: 10, top: 0, right: 20, bottom: 10 }), false);
  assert.equal(rectsIntersect(box, { left: 5, top: 5, right: 15, bottom: 15 }), true);
  assert.equal(rectsIntersect(box, { left: 2, top: 2, right: 4, bottom: 4 }), true);
  assert.deepEqual(normalizeRect(10, 10, 0, 0), { left: 0, top: 0, right: 10, bottom: 10 });
});
