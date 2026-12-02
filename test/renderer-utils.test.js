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
