const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const MAX_ENTRIES = 2000;
const MAX_DETAIL_LENGTH = 300;

// Newest first. Writes are queued so recording a request never waits on the disk.
function createActivityLog(file) {
  let entries = null;
  let queue = Promise.resolve();

  const load = () => {
    if (entries) return entries;
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      entries = Array.isArray(raw) ? raw.slice(0, MAX_ENTRIES) : [];
    } catch {
      entries = [];
    }
    return entries;
  };

  const persist = () => {
    const snapshot = JSON.stringify(entries);
    queue = queue.then(async () => {
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp`;
      await fsp.writeFile(tmp, snapshot);
      await fsp.rename(tmp, file);
    }).catch(() => {
      // A failed write keeps the entries in memory; the next write retries the whole list.
    });
  };

  return {
    add(entry) {
      load();
      entries.unshift({ ...entry, detail: String(entry.detail ?? '').slice(0, MAX_DETAIL_LENGTH) });
      if (entries.length > MAX_ENTRIES) entries.length = MAX_ENTRIES;
      persist();
    },
    list(limit = MAX_ENTRIES) {
      return structuredClone(load().slice(0, limit));
    },
    clear() {
      entries = [];
      persist();
    },
  };
}

module.exports = { createActivityLog, MAX_ENTRIES };
