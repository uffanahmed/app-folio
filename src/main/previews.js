const fs = require('node:fs/promises');
const { app, nativeImage } = require('electron');

const MAX_CACHE_ENTRIES = 1500;
const MIN_SIZE = 32;
const MAX_SIZE = 512;

const cache = new Map();

// Electron 4x on macOS 26 crashes (SIGTRAP) when many QuickLook/IconServices calls run at once,
// so native preview calls are queued and capped.
const MAX_NATIVE_CALLS = 2;
const pending = [];
let running = 0;

function runNative(task) {
  return new Promise((resolve, reject) => {
    pending.push({ task, resolve, reject });
    drain();
  });
}

function drain() {
  while (running < MAX_NATIVE_CALLS && pending.length > 0) {
    const { task, resolve, reject } = pending.shift();
    running += 1;
    Promise.resolve()
      .then(task)
      .then(resolve, reject)
      .finally(() => {
        running -= 1;
        drain();
      });
  }
}

// Map keeps insertion order, so deleting the first key evicts the oldest entry.
function remember(key, value) {
  cache.set(key, value);
  if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  return value;
}

// Thumbnails are rendered at 2x so they stay sharp on Retina displays.
async function getThumbnail(filePath, size) {
  const stats = await fs.stat(filePath);
  if (stats.isDirectory()) return null;

  const px = Math.round(Math.min(Math.max(Number(size) || 128, MIN_SIZE), MAX_SIZE) * 2);
  const key = `thumb|${filePath}|${px}|${stats.mtimeMs}`;
  if (cache.has(key)) return cache.get(key);

  try {
    const image = await runNative(() =>
      nativeImage.createThumbnailFromPath(filePath, { width: px, height: px }),
    );
    return remember(key, image.isEmpty() ? null : image.toDataURL());
  } catch {
    return remember(key, null);
  }
}

async function getIcon(filePath) {
  const key = `icon|${filePath}`;
  if (cache.has(key)) return cache.get(key);

  try {
    const image = await runNative(() => app.getFileIcon(filePath, { size: 'large' }));
    return remember(key, image.isEmpty() ? null : image.toDataURL());
  } catch {
    return remember(key, null);
  }
}

module.exports = { getThumbnail, getIcon };
