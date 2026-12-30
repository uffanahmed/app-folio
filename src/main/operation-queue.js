const fs = require('node:fs/promises');
const path = require('node:path');
const fileService = require('./file-service');

const HISTORY_LIMIT = 30;
const fingerprint = (stat) => [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':');

function createOperationQueue({ notify, trash }) {
  let nextId = 1;
  let draining = false;
  const jobs = [];
  const scheduled = [];
  const snapshot = () => jobs.map(({ id, label, status, done, total, count, errors, undoErrors, journal, cancelled }) => ({
    id, label, status, done, total, count, errors: [...errors], undoErrors: [...undoErrors],
    canCancel: !cancelled && ['queued', 'running'].includes(status),
    canUndo: ['completed', 'cancelled'].includes(status) && journal.length > 0,
  }));
  const publish = () => notify(snapshot());

  const drain = async () => {
    if (draining) return;
    draining = true;
    for (let job; (job = scheduled.shift());) {
      if (job.status === 'cancelled') continue;
      const undo = job.status === 'undo queued';
      job.status = undo ? 'undoing' : 'running';
      publish();
      if (undo) {
        const remaining = [];
        for (const entry of [...job.journal].reverse()) {
          try {
            const stat = await fs.lstat(entry.target);
            if (!stat.isFile() || fingerprint(stat) !== entry.fingerprint) throw new Error('Destination changed since transfer.');
            if (entry.mode === 'copy') {
              await trash(entry.target);
            } else {
              // link() restores the original name atomically, without replacing an existing entry.
              await fs.link(entry.target, entry.source);
              await fs.unlink(entry.target);
            }
          } catch (error) {
            remaining.unshift(entry);
            job.undoErrors.push({ path: entry.target, message: error.message });
          }
        }
        job.journal = remaining;
        job.status = remaining.length ? 'completed' : 'undone';
      } else {
        for (const { source, destination, expectedTarget } of job.items) {
          if (job.cancelled) break;
          try {
            const folder = await fileService.statEntry(destination);
            if (!folder.isDirectory) throw new Error('The destination is not a folder.');
            const transfer = job.mode === 'move' ? fileService.moveEntries : fileService.copyEntries;
            const result = await transfer([source], destination, async ({ target, sourceStats }) => {
              if (!sourceStats.isFile()) return;
              try {
                const stat = await fs.lstat(target);
                if (stat.isFile() && (job.mode === 'copy' || sourceStats.dev === stat.dev)) {
                  job.journal.push({ mode: job.mode, source, target, fingerprint: fingerprint(stat) });
                }
              } catch (error) {
                job.undoErrors.push({ path: target, message: `Undo unavailable: ${error.message}` });
              }
            }, expectedTarget);
            job.count += result.count;
            job.errors.push(...result.errors);
          } catch (error) {
            job.errors.push({ path: source, message: error.message });
          }
          job.done += 1;
          publish();
        }
        job.status = job.cancelled ? 'cancelled' : 'completed';
        job.resolve({ count: job.count, errors: job.errors, cancelled: job.cancelled });
      }
      delete job.items;
      delete job.resolve;
      while (jobs.length > HISTORY_LIMIT) {
        const index = jobs.findIndex((entry) => ['completed', 'cancelled', 'undone'].includes(entry.status));
        if (index < 0) break;
        jobs.splice(index, 1);
      }
      publish();
    }
    draining = false;
  };

  const enqueue = (mode, items, label) => {
    if (!['copy', 'move'].includes(mode) || !Array.isArray(items) || !items.length
      || !items.every(({ source, destination }) =>
        typeof source === 'string' && path.isAbsolute(source) && typeof destination === 'string' && path.isAbsolute(destination))) {
      throw new TypeError('Queue operations require a copy or move and absolute source and destination paths.');
    }
    return new Promise((resolve) => {
      const job = { id: nextId++, mode, items, label, status: 'queued', done: 0, total: items.length,
        count: 0, cancelled: false, errors: [], undoErrors: [], journal: [], resolve };
      jobs.push(job);
      scheduled.push(job);
      publish();
      void drain();
    });
  };

  const cancel = (id) => {
    const job = jobs.find((entry) => entry.id === id);
    if (!job || job.cancelled || !['queued', 'running'].includes(job.status)) throw new Error('This operation cannot be cancelled.');
    job.cancelled = true;
    if (job.status === 'queued') {
      job.status = 'cancelled';
      job.resolve({ count: 0, errors: [], cancelled: true });
      delete job.items;
      delete job.resolve;
    }
    publish();
  };

  const undo = (id) => {
    const job = jobs.find((entry) => entry.id === id);
    if (!job || !['completed', 'cancelled'].includes(job.status) || !job.journal.length) {
      throw new Error('No supported items remain to undo.');
    }
    job.undoErrors = [];
    job.status = 'undo queued';
    scheduled.push(job);
    publish();
    void drain();
  };

  return { snapshot, enqueue, cancel, undo };
}

module.exports = { createOperationQueue };
