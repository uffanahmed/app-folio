const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { moveEntry, availableDestination } = require('./files');

// Folio's own Trash for items deleted from the web view. Each item is moved into items/<id>/<name>
// and described in index.json, so it can be restored to its original place later.
// Errors are plain Errors. The server turns them into HTTP responses.
function createFolioTrash(dir) {
  const itemsDir = path.join(dir, 'items');
  const indexFile = path.join(dir, 'index.json');
  let queue = Promise.resolve();

  // Runs one index-changing task at a time so concurrent requests can't overwrite each other.
  const serial = (task) => {
    const run = queue.then(task);
    queue = run.catch(() => {});
    return run;
  };

  async function readIndex() {
    try {
      const data = JSON.parse(await fsp.readFile(indexFile, 'utf8'));
      return Array.isArray(data.items) ? data.items : [];
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  async function writeIndex(items) {
    await fsp.mkdir(dir, { recursive: true });
    const tmp = `${indexFile}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify({ items }, null, 2));
    await fsp.rename(tmp, indexFile);
  }

  const list = () =>
    serial(async () => (await readIndex()).sort((a, b) => b.deletedMs - a.deletedMs));

  const find = async (id) => (await readIndex()).find((item) => item.id === id) ?? null;

  // Moves an item into Folio Trash. Accepts any entry, including a folder, but not a symlink's target.
  const add = (sourcePath) =>
    serial(async () => {
      const stats = await fsp.lstat(sourcePath);
      const id = crypto.randomUUID();
      const name = path.basename(sourcePath);
      const stored = path.join(itemsDir, id, name);
      await fsp.mkdir(path.dirname(stored), { recursive: true });
      await moveEntry(sourcePath, stored);
      const items = await readIndex();
      items.push({ id, name, originalPath: sourcePath, stored, isDirectory: stats.isDirectory(), deletedMs: Date.now() });
      await writeIndex(items);
    });

  // Moves an item back into parentDir, using "name (2)" if the name is taken. Returns the name it got.
  const restore = (id, parentDir) =>
    serial(async () => {
      const items = await readIndex();
      const record = items.find((item) => item.id === id);
      if (!record) throw new Error('This item is no longer in Folio Trash');
      const target = await availableDestination(parentDir, record.name);
      await moveEntry(record.stored, target);
      await fsp.rm(path.dirname(record.stored), { recursive: true, force: true });
      await writeIndex(items.filter((item) => item.id !== id));
      return path.basename(target);
    });

  // Permanently deletes the given ids, or everything when ids is null.
  const purge = (ids) =>
    serial(async () => {
      const items = await readIndex();
      const doomed = ids === null ? items : items.filter((item) => ids.includes(item.id));
      for (const item of doomed) {
        await fsp.rm(path.join(itemsDir, item.id), { recursive: true, force: true });
      }
      const doomedIds = new Set(doomed.map((item) => item.id));
      await writeIndex(items.filter((item) => !doomedIds.has(item.id)));
      return doomed.length;
    });

  return { list, find, add, restore, purge };
}

module.exports = { createFolioTrash };
