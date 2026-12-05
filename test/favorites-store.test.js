const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createFavoritesStore } = require('../src/main/favorites-store');

let root;
let filePath;
let store;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'folio-favorites-test-'));
  filePath = path.join(root, 'favorites.json');
  store = createFavoritesStore(filePath);
  store.load();
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

test('favorites store persists nested groups and pinned paths', () => {
  const parent = store.createGroup(null, 'Work');
  const child = store.createGroup(parent.id, 'Projects');
  const nested = store.createGroup(child.id, 'References');
  const result = store.addItems(nested.id, [
    { path: '/Users/me/plan', name: 'plan', isDirectory: true },
    { path: '/Users/me/notes.txt', name: 'notes.txt', isDirectory: false },
  ]);

  assert.deepEqual(result, { added: 2, duplicates: 0 });

  const restored = createFavoritesStore(filePath);
  const groups = restored.load();
  assert.equal(groups[0].name, 'Work');
  assert.equal(groups[0].children[0].name, 'Projects');
  assert.equal(groups[0].children[0].children[0].name, 'References');
  assert.deepEqual(
    groups[0].children[0].children[0].children.map(({ name, isDirectory }) => ({ name, isDirectory })),
    [
      { name: 'plan', isDirectory: true },
      { name: 'notes.txt', isDirectory: false },
    ],
  );
});

test('favorites store ignores duplicate paths within a group and removes nested nodes', () => {
  const parent = store.createGroup(null, 'Work');
  const child = store.createGroup(parent.id, 'Archive');
  const item = { path: '/Users/me/readme.md', name: 'readme.md', isDirectory: false };

  assert.deepEqual(store.addItems(child.id, [item, item]), { added: 1, duplicates: 1 });
  store.renameGroup(child.id, 'Old projects');
  assert.equal(store.getGroups()[0].children[0].name, 'Old projects');

  store.deleteNode(parent.id);
  assert.deepEqual(store.getGroups(), []);
});

test('favorites store rejects missing groups and blank names', () => {
  assert.throws(() => store.createGroup(null, '  '), /group name/);
  assert.throws(() => store.createGroup('missing', 'Nested'), /parent group/);
  assert.throws(() => store.addItems('missing', []), /destination group/);
});
