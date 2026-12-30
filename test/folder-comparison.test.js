const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { compareFolders } = require('../src/main/folder-comparison');

test('comparison finds nested differences, type conflicts and skips symbolic links', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'folio-compare-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const left = path.join(root, 'left');
  const right = path.join(root, 'right');
  await Promise.all([left, right].map((dir) => fs.mkdir(path.join(dir, 'nested'), { recursive: true })));
  const timestamp = new Date('2024-01-01T00:00:00Z');
  await Promise.all([left, right].map(async (dir) => {
    const file = path.join(dir, 'equal');
    await fs.writeFile(file, 'same');
    await fs.utimes(file, timestamp, timestamp);
  }));
  await fs.writeFile(path.join(left, 'changed'), 'different');
  await fs.writeFile(path.join(right, 'changed'), 'x');
  await fs.mkdir(path.join(left, 'conflict'));
  await fs.writeFile(path.join(right, 'conflict'), 'file');
  await fs.writeFile(path.join(left, 'nested', 'missing'), 'file');
  await fs.mkdir(path.join(right, 'only-right'));
  await fs.symlink(root, path.join(left, 'link'));
  await fs.writeFile(path.join(left, '.hidden'), 'hidden');

  assert.deepEqual((await compareFolders(left, right)).rows, [
    { relative: 'changed', status: 'changed' },
    { relative: 'conflict', status: 'conflict' },
    { relative: 'link', status: 'unsupported' },
    { relative: path.join('nested', 'missing'), status: 'left', copyable: true },
    { relative: 'only-right', status: 'right', copyable: false },
  ]);
  assert.ok((await compareFolders(left, right, { showHidden: true })).rows.some(({ relative }) => relative === '.hidden'));
  await assert.rejects(compareFolders(left, left), /different folders/);
});
