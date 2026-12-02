const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const fileService = require('../src/main/file-service');

let root;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'appfolio-test-'));
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const write = (rel, content = 'data') => fs.writeFile(path.join(root, rel), content);
const exists = (rel) => fs.access(path.join(root, rel)).then(() => true, () => false);

test('resolveTarget keeps a free name and adds "copy" suffixes on conflicts', async () => {
  const dir = path.join(root, 'dest');
  await fs.mkdir(dir);
  assert.equal(await fileService.resolveTarget(dir, 'notes.txt'), path.join(dir, 'notes.txt'));

  await fs.writeFile(path.join(dir, 'notes.txt'), '');
  assert.equal(await fileService.resolveTarget(dir, 'notes.txt'), path.join(dir, 'notes copy.txt'));

  await fs.writeFile(path.join(dir, 'notes copy.txt'), '');
  assert.equal(await fileService.resolveTarget(dir, 'notes.txt'), path.join(dir, 'notes copy 2.txt'));
});

test('copyEntries copies into another folder without overwriting', async () => {
  await write('a.txt', 'hello');
  await fs.mkdir(path.join(root, 'dest'));
  await write('dest/a.txt', 'existing');

  const result = await fileService.copyEntries([path.join(root, 'a.txt')], path.join(root, 'dest'));

  assert.equal(result.count, 1);
  assert.deepEqual(result.errors, []);
  assert.equal(await fs.readFile(path.join(root, 'dest/a.txt'), 'utf8'), 'existing');
  assert.equal(await fs.readFile(path.join(root, 'dest/a copy.txt'), 'utf8'), 'hello');
  assert.equal(await exists('a.txt'), true);
});

test('moveEntries moves a file and removes the source', async () => {
  await write('b.txt', 'moved');
  await fs.mkdir(path.join(root, 'dest'));

  const result = await fileService.moveEntries([path.join(root, 'b.txt')], path.join(root, 'dest'));

  assert.equal(result.count, 1);
  assert.equal(await exists('b.txt'), false);
  assert.equal(await fs.readFile(path.join(root, 'dest/b.txt'), 'utf8'), 'moved');
});

test('moveEntries within the same folder is a no-op', async () => {
  await write('c.txt', 'keep');

  const result = await fileService.moveEntries([path.join(root, 'c.txt')], root);

  assert.deepEqual(result, { count: 0, errors: [] });
  assert.equal(await fs.readFile(path.join(root, 'c.txt'), 'utf8'), 'keep');
});

test('copying a folder into itself is rejected', async () => {
  const folder = path.join(root, 'outer');
  await fs.mkdir(path.join(folder, 'inner'), { recursive: true });

  const result = await fileService.copyEntries([folder], path.join(folder, 'inner'));

  assert.equal(result.count, 0);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0].message, /into itself/);
});

test('renameEntry renames, and rejects conflicts and invalid names', async () => {
  await write('old.txt');
  await write('taken.txt');
  const source = path.join(root, 'old.txt');

  await assert.rejects(fileService.renameEntry(source, 'taken.txt'), /already exists/);
  await assert.rejects(fileService.renameEntry(source, 'bad/name'), /valid name/);
  await assert.rejects(fileService.renameEntry(source, '   '), /valid name/);

  const renamed = await fileService.renameEntry(source, 'new.txt');
  assert.equal(renamed, path.join(root, 'new.txt'));
  assert.equal(await exists('old.txt'), false);
});
