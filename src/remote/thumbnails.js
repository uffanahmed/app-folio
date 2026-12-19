const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const THUMB_SIZE = 320;
const MAX_PARALLEL = 2;
const TIMEOUT_MS = 20000;

// Thumbnails come from macOS Quick Look, so images, videos and documents all get a frame or page preview.
// Results are cached on disk keyed by path, size and mtime, so an edited file gets a fresh thumbnail.
function createThumbnailService(cacheDir) {
  let running = 0;
  const queue = [];
  const pending = new Map();

  const runNext = () => {
    if (running >= MAX_PARALLEL || queue.length === 0) return;
    running += 1;
    const job = queue.shift();
    job().finally(() => {
      running -= 1;
      runNext();
    });
  };

  const generate = (filePath, outFile) =>
    new Promise((resolve) => {
      const workDir = `${outFile}.work`;
      fs.mkdir(workDir, { recursive: true })
        .then(() => {
          execFile('qlmanage', ['-t', '-s', String(THUMB_SIZE), '-o', workDir, filePath], { timeout: TIMEOUT_MS }, () => {
            fs.readdir(workDir)
              .then(async (names) => {
                const png = names.find((name) => name.toLowerCase().endsWith('.png'));
                if (png) await fs.rename(path.join(workDir, png), outFile);
                resolve(png ? outFile : null);
              })
              .catch(() => resolve(null))
              .finally(() => fs.rm(workDir, { recursive: true, force: true }));
          });
        })
        .catch(() => resolve(null));
    });

  async function thumbnailFor(filePath) {
    const stats = await fs.stat(filePath);
    if (!stats.isFile()) return null;
    const key = crypto.createHash('sha1').update(`${filePath}|${stats.size}|${stats.mtimeMs}`).digest('hex');
    const outFile = path.join(cacheDir, `${key}.png`);
    if (await fs.access(outFile).then(() => true, () => false)) return outFile;
    if (pending.has(key)) return pending.get(key);

    await fs.mkdir(cacheDir, { recursive: true });
    const promise = new Promise((resolve) => {
      queue.push(() => generate(filePath, outFile).then(resolve));
      runNext();
    }).finally(() => pending.delete(key));
    pending.set(key, promise);
    return promise;
  }

  return { thumbnailFor };
}

module.exports = { createThumbnailService };
