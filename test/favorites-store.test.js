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

test('favorites store reorders nodes, re-parents them and rejects cycles', () => {
  const a = store.createGroup(null, 'A');
  const b = store.createGroup(null, 'B');
  const child = store.createGroup(a.id, 'Child');
  store.addItems(null, [{ path: '/x', name: 'x', isDirectory: true }]);
  const pinned = store.getGroups()[2];

  store.moveNode(b.id, null, a.id);
  assert.deepEqual(store.getGroups().map((n) => n.name), ['B', 'A', 'x']);
  store.moveNode(pinned.id, a.id, child.id);
  assert.deepEqual(store.getGroups()[1].children.map((n) => n.name), ['x', 'Child']);
  store.moveNode(a.id, null, null);
  assert.equal(store.getGroups().at(-1).name, 'A');

  assert.throws(() => store.moveNode(a.id, child.id), /into itself/);
  assert.throws(() => store.moveNode(a.id, 'missing'), /destination/);
  assert.throws(() => store.moveNode('missing', null), /no longer exists/);
});

test('favorites store seeds defaults once as movable favorites', () => {
  store.createGroup(null, 'Work');
  store.seedDefaults([{ name: 'Home', path: '/Users/me' }, { name: 'Home', path: '/Users/me' }]);
  store.seedDefaults([{ name: 'Other', path: '/other' }]);

  const nodes = createFavoritesStore(filePath);
  nodes.load();
  assert.deepEqual(nodes.getGroups().map((n) => n.name), ['Home', 'Work']);
  assert.equal(nodes.getGroups()[0].builtin, true);
  nodes.moveNode(nodes.getGroups()[0].id, nodes.getGroups()[1].id);
  assert.equal(nodes.getGroups()[0].children[0].name, 'Home');
});

test('favorites store adds only new defaults to a v1 store and keeps deleted ones removed', async () => {
  await fs.writeFile(filePath, JSON.stringify({ seeded: true, groups: [] }));
  const upgraded = createFavoritesStore(filePath);
  upgraded.load();
  upgraded.seedDefaults([
    { name: 'Home', path: '/Users/me', addedIn: 1 },
    { name: 'Applications', path: '/Applications', addedIn: 2 },
  ]);

  assert.deepEqual(upgraded.getGroups().map((n) => n.name), ['Applications']);
  const reloaded = createFavoritesStore(filePath);
  reloaded.load();
  reloaded.seedDefaults([{ name: 'Applications', path: '/Applications', addedIn: 2 }]);
  assert.equal(reloaded.getGroups().length, 1);
});
