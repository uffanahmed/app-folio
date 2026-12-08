const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createPreviewCache } = require('../src/main/preview-cache');

const setup = async () => {
  const root = await fs.mkdtemp(path.join(process.env.TMPDIR || os.tmpdir(), 'folio-cache-'));
  const media = path.join(root, 'media');
  await fs.mkdir(media);
  const file = path.join(media, 'clip.mp4');
  await fs.writeFile(file, 'video-bytes');
  const cache = createPreviewCache(path.join(root, 'cache'));
  return { root, file, cache };
};

test('stored previews are found by lookup and removed by clear', async () => {
  const { root, file, cache } = await setup();
  try {
    const before = await cache.lookup([file]);
    assert.deepEqual(before[file].slots, {});

    await cache.store(before[file].key, 'thumb', Buffer.from('jpeg'));
    await cache.store(before[file].key, 'frame-0', Buffer.from('frame'));

    const after = await cache.lookup([file]);
    assert.equal(after[file].key, before[file].key);
    assert.deepEqual(Object.keys(after[file].slots).sort(), ['frame-0', 'thumb']);
    assert.equal(await cache.size(), 'jpeg'.length + 'frame'.length);

    await cache.clear();
    assert.equal(await cache.size(), 0);
    assert.deepEqual((await cache.lookup([file]))[file].slots, {});
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('editing a file changes its key so stale previews are not served', async () => {
  const { root, file, cache } = await setup();
  try {
    const { key } = (await cache.lookup([file]))[file];
    await cache.store(key, 'thumb', Buffer.from('old'));

    const later = new Date(Date.now() + 60_000);
    await fs.utimes(file, later, later);

    const edited = await cache.lookup([file]);
    assert.notEqual(edited[file].key, key);
    assert.deepEqual(edited[file].slots, {});
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('clear with an age window removes only entries written within it', async () => {
  const { root, file, cache } = await setup();
  try {
    const { key } = (await cache.lookup([file]))[file];
    const recent = await cache.store(key, 'thumb', Buffer.from('recent'));
    const older = await cache.store(key, 'frame-0', Buffer.from('older'));
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fs.utimes(older, twoHoursAgo, twoHoursAgo);

    await cache.clear(60 * 60 * 1000);

    const slots = (await cache.lookup([file]))[file].slots;
    assert.deepEqual(Object.keys(slots), ['frame-0']);
    assert.equal(await cache.size(), 'older'.length);
    await assert.rejects(fs.access(recent));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('folders get a key so their mosaic composite can be stored and found', async () => {
  const { root, file, cache } = await setup();
  try {
    const folder = path.dirname(file);
    const { key } = (await cache.lookup([folder]))[folder];
    await cache.store(key, 'mosaic-hidden', Buffer.from('composite'));

    const found = (await cache.lookup([folder]))[folder];
    assert.equal(found.key, key);
    assert.deepEqual(Object.keys(found.slots), ['mosaic-hidden']);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('store rejects malformed keys, unknown slots and empty data', async () => {
  const { root, file, cache } = await setup();
  try {
    const { key } = (await cache.lookup([file]))[file];
    await assert.rejects(cache.store('../escape', 'thumb', Buffer.from('x')), TypeError);
    await assert.rejects(cache.store(key, 'frame-10', Buffer.from('x')), TypeError);
    await assert.rejects(cache.store(key, 'thumb', Buffer.alloc(0)), RangeError);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('lookup ignores relative paths and missing files', async () => {
  const { root, cache } = await setup();
  try {
    const result = await cache.lookup(['relative/clip.mp4', path.join(root, 'missing.mp4')]);
    assert.deepEqual(result, {});
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
