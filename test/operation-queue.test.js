const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createOperationQueue } = require('../src/main/operation-queue');

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'folio-queue-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const destination = path.join(root, 'target');
  await fs.mkdir(destination);
  const source = path.join(root, 'a.txt');
  await fs.writeFile(source, 'original');
  const events = [];
  let onChange;
  const queue = createOperationQueue({
    notify: (jobs) => {
      events.push(jobs);
      onChange?.(jobs);
    },
    trash: (file) => fs.rename(file, path.join(root, 'trashed.txt')),
  });
  const until = (predicate) => new Promise((resolve) => {
    onChange = (jobs) => {
      if (predicate(jobs[0])) {
        onChange = null;
        resolve(jobs[0]);
      }
    };
  });
  return { root, destination, source, queue, events, until };
}

test('transfers run one job at a time and queued work can be cancelled', async (t) => {
  const { queue, source, destination, events } = await setup(t);
  const items = [{ source, destination }];
  const first = queue.enqueue('copy', items, 'First');
  const second = queue.enqueue('copy', items, 'Second');
  queue.cancel(queue.snapshot()[1].id);
  assert.equal((await second).cancelled, true);
  assert.equal((await first).count, 1);
  assert.deepEqual(await fs.readdir(destination), ['a.txt']);
  assert.ok(events.some((jobs) => jobs.map((job) => job.status).join() === 'running,queued'));
  assert.ok(events.every((jobs) => jobs.filter((job) => job.status === 'running').length <= 1));
});

test('copy undo trashes unchanged outputs but leaves edited outputs alone', { timeout: 5000 }, async (t) => {
  const { queue, source, root, destination, until } = await setup(t);
  const edited = path.join(root, 'edited.txt');
  await fs.writeFile(edited, 'original');
  assert.equal((await queue.enqueue('copy', [source, edited].map((file) => ({ source: file, destination })), 'Copy')).count, 2);
  await fs.writeFile(path.join(destination, 'edited.txt'), 'updated contents');
  const complete = until((job) => job.status === 'completed' && job.undoErrors.length);
  queue.undo(queue.snapshot()[0].id);
  assert.match((await complete).undoErrors[0].message, /changed/i);
  assert.equal(await fs.readFile(source, 'utf8'), 'original');
  assert.equal(await fs.readFile(path.join(root, 'trashed.txt'), 'utf8'), 'original');
  assert.equal(await fs.readFile(path.join(destination, 'edited.txt'), 'utf8'), 'updated contents');
});

test('move undo refuses to overwrite an occupied original path and can be retried', { timeout: 5000 }, async (t) => {
  const { queue, source, destination, until } = await setup(t);
  const target = path.join(destination, 'a.txt');
  assert.equal((await queue.enqueue('move', [{ source, destination }], 'Move')).count, 1);
  await fs.writeFile(source, 'replacement');
  const id = queue.snapshot()[0].id;
  const blocked = until((job) => job.status === 'completed' && job.undoErrors.length);
  queue.undo(id);
  await blocked;
  assert.equal(await fs.readFile(source, 'utf8'), 'replacement');
  assert.equal(await fs.readFile(target, 'utf8'), 'original');
  await fs.unlink(source);
  const undone = until((job) => job.status === 'undone');
  queue.undo(id);
  await undone;
  assert.equal(await fs.readFile(source, 'utf8'), 'original');
  await assert.rejects(fs.access(target), { code: 'ENOENT' });
});

test('an exact comparison copy cannot overwrite a file created after review', async (t) => {
  const { queue, source, destination } = await setup(t);
  const expectedTarget = path.join(destination, 'a.txt');
  await fs.writeFile(expectedTarget, 'new destination file');
  const result = await queue.enqueue('copy', [{ source, destination, expectedTarget }], 'Comparison copy');
  assert.equal(result.count, 0);
  assert.equal(result.errors.length, 1);
  assert.equal(await fs.readFile(expectedTarget, 'utf8'), 'new destination file');
  assert.deepEqual(await fs.readdir(destination), ['a.txt']);
});

test('a comparison copy preserves modification time so it no longer shows as changed', async (t) => {
  const { queue, source, root, destination } = await setup(t);
  const { compareFolders } = require('../src/main/folder-comparison');
  const timestamp = new Date('2024-01-01T00:00:00Z');
  await fs.utimes(source, timestamp, timestamp);
  const expectedTarget = path.join(destination, 'a.txt');
  const result = await queue.enqueue('copy', [{ source, destination, expectedTarget }], 'Comparison copy');
  assert.equal(result.count, 1);
  assert.deepEqual(result.errors, []);
  const { rows } = await compareFolders(root, destination);
  assert.equal(rows.some(({ relative }) => relative === 'a.txt'), false);
  assert.equal(await fs.readFile(expectedTarget, 'utf8'), 'original');
});
