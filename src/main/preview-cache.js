const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

// Generated previews are JPEG files named "<key>-<slot>.jpg".
// The key hashes path, size and mtime, so editing a file produces a new key and the old entry is simply unused.
const KEY_PATTERN = /^[a-f0-9]{40}$/;
const SLOT_PATTERN = /^(thumb|mosaic|mosaic-hidden|frame-[0-9])$/;
const ENTRY_PATTERN = /^([a-f0-9]{40})-(thumb|mosaic|mosaic-hidden|frame-[0-9])\.jpg$/;
const MAX_BYTES = 8 * 1024 * 1024;

const keyFor = (filePath, stats) =>
  crypto.createHash('sha1').update(`${filePath}|${stats.size}|${stats.mtimeMs}`).digest('hex');

function createPreviewCache(dir) {
  // Reads the folder once per call so a batch of lookups costs one readdir.
  async function lookup(paths) {
    const names = await fs.readdir(dir).catch(() => []);
    const slotsByKey = new Map();
    for (const name of names) {
      const match = ENTRY_PATTERN.exec(name);
      if (!match) continue;
      const [, key, slot] = match;
      if (!slotsByKey.has(key)) slotsByKey.set(key, {});
      slotsByKey.get(key)[slot] = path.join(dir, name);
    }

    const result = {};
    await Promise.all(paths.map(async (filePath) => {
      if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) return;
      try {
        const stats = await fs.stat(filePath);
        if (!stats.isFile() && !stats.isDirectory()) return;
        const key = keyFor(filePath, stats);
        result[filePath] = { key, slots: slotsByKey.get(key) ?? {} };
      } catch {
        // Missing files simply have no preview.
      }
    }));
    return result;
  }

  async function store(key, slot, data) {
    if (!KEY_PATTERN.test(key) || !SLOT_PATTERN.test(slot)) throw new TypeError('Invalid preview cache entry');
    const buffer = Buffer.from(data);
    if (buffer.length === 0 || buffer.length > MAX_BYTES) throw new RangeError('Preview cache entry has an invalid size');

    await fs.mkdir(dir, { recursive: true });
    const target = path.join(dir, `${key}-${slot}.jpg`);
    // Write to a temporary name first so a half-written file is never served.
    const temp = `${target}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(temp, buffer);
    await fs.rename(temp, target);
    return target;
  }

  async function size() {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    let total = 0;
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const stats = await fs.stat(path.join(dir, entry.name)).catch(() => null);
      if (stats) total += stats.size;
    }
    return total;
  }

  // Without a window, everything is removed. With maxAgeMs, only entries written within that window are removed.
  async function clear(maxAgeMs) {
    if (maxAgeMs === undefined) {
      await fs.rm(dir, { recursive: true, force: true });
      return;
    }
    const cutoff = Date.now() - maxAgeMs;
    const entries = await fs.readdir(dir).catch(() => []);
    await Promise.all(entries.map(async (name) => {
      const file = path.join(dir, name);
      const stats = await fs.stat(file).catch(() => null);
      if (stats?.isFile() && stats.mtimeMs >= cutoff) await fs.rm(file, { force: true });
    }));
  }

  return { lookup, store, size, clear, dir };
}

module.exports = { createPreviewCache };
