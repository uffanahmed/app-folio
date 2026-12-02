const fs = require('node:fs/promises');
const { app, nativeImage } = require('electron');

const MAX_CACHE_ENTRIES = 1500;
const MIN_SIZE = 32;
const MAX_SIZE = 512;

const cache = new Map();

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
    const image = await nativeImage.createThumbnailFromPath(filePath, { width: px, height: px });
    return remember(key, image.isEmpty() ? null : image.toDataURL());
  } catch {
    return remember(key, null);
  }
}

async function getIcon(filePath) {
  const key = `icon|${filePath}`;
  if (cache.has(key)) return cache.get(key);

  try {
    const image = await app.getFileIcon(filePath, { size: 'large' });
    return remember(key, image.isEmpty() ? null : image.toDataURL());
  } catch {
    return remember(key, null);
  }
}

module.exports = { getThumbnail, getIcon };
