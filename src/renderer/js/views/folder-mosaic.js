import { api } from '../api.js';
import { state } from '../state.js';
import { MEDIA_SHARE, mediaUrl } from '../utils/media.js';
import { JPEG_QUALITY, THUMB_EDGE, loadPreviewMedia } from '../utils/thumbnail-jobs.js';
import { createPreview } from './previews.js';

// Folder contents change rarely, and every render would otherwise ask the main process again.
const CACHE_MS = 30_000;
const cache = new Map();

const lookup = (dirPath) => {
  const key = `${state.showHidden ? 1 : 0}:${dirPath}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.promise;
  const promise = api.folderMosaic(dirPath, { showHidden: state.showHidden }).catch(() => null);
  cache.set(key, { at: Date.now(), promise });
  return promise;
};

// Hidden files can change which samples are picked, so they get their own cached composite.
const compositeSlot = () => (state.showHidden ? 'mosaic-hidden' : 'mosaic');

const buildMosaic = (samples) => {
  const mosaic = document.createElement('span');
  mosaic.className = `glyph folder-mosaic cells-${samples.length}`;
  mosaic.append(
    ...samples.map((filePath) => {
      const cell = document.createElement('span');
      cell.className = 'mosaic-cell';
      const name = filePath.slice(filePath.lastIndexOf('/') + 1);
      // The cell stands in for a list row, so the preview's loaded state applies to it.
      const media = createPreview(cell, { name, path: filePath, isDirectory: false });
      if (media) cell.append(media);
      return cell;
    }),
  );
  return mosaic;
};

const buildCachedMosaic = (url) => {
  const mosaic = document.createElement('span');
  mosaic.className = 'glyph folder-mosaic cells-image';
  const image = document.createElement('img');
  image.className = 'mosaic-composite';
  image.alt = '';
  image.src = url;
  mosaic.append(image);
  return mosaic;
};

// Same layout as the cells-N grid in styles.css, expressed as [x, y, width, height].
const cellRects = (count, size) => {
  const half = size / 2;
  if (count === 1) return [[0, 0, size, size]];
  if (count === 2) return [[0, 0, half, size], [half, 0, half, size]];
  if (count === 3) return [[0, 0, half, size], [half, 0, half, half], [half, half, half, half]];
  return [[0, 0, half, half], [half, 0, half, half], [0, half, half, half], [half, half, half, half]];
};

const loadImage = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });

const drawCover = (ctx, image, [x, y, width, height]) => {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (image.naturalWidth - sourceWidth) / 2;
  const sourceY = (image.naturalHeight - sourceHeight) / 2;
  ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
};

// Renders the samples into one JPEG. Returns null if any sample has no preview to draw.
const renderComposite = async (samples) => {
  const previews = await Promise.all(samples.map((filePath) => loadPreviewMedia(entryFor(filePath))));
  if (previews.some((preview) => !preview)) return null;
  const images = await Promise.all(previews.map((preview) => loadImage(preview.poster)));

  const canvas = document.createElement('canvas');
  canvas.width = THUMB_EDGE;
  canvas.height = THUMB_EDGE;
  const ctx = canvas.getContext('2d');
  cellRects(images.length, THUMB_EDGE).forEach((rect, index) => drawCover(ctx, images[index], rect));
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
};

const entryFor = (filePath) => ({ name: filePath.slice(filePath.lastIndexOf('/') + 1), path: filePath, isDirectory: false });

// Built after the cells are shown, so storing the composite never delays the first paint.
const storeComposite = async (key, slot, samples) => {
  try {
    const bytes = await renderComposite(samples);
    if (bytes) await api.previewStore(key, slot, bytes);
  } catch {
    // Without a stored composite the cells keep working; it is only a speed-up for the next visit.
  }
};

// Swaps a folder's icon for a mosaic when 80% or more of its files are pictures or videos.
export const applyFolderMosaic = async (li, entry) => {
  const result = await lookup(entry.path);
  if (!result || result.files === 0 || result.samples.length === 0) return;
  if (result.media / result.files < MEDIA_SHARE) return;
  const status = (await api.previewStatus([entry.path]).catch(() => ({})))[entry.path];
  // The row may have been rebuilt while the lookups were running.
  if (!li.isConnected || li.dataset.path !== entry.path) return;
  const glyph = li.querySelector('.glyph');
  if (!glyph) return;

  const slot = compositeSlot();
  if (status?.slots[slot]) {
    glyph.replaceWith(buildCachedMosaic(mediaUrl(status.slots[slot])));
    return;
  }
  glyph.replaceWith(buildMosaic(result.samples));
  if (status) void storeComposite(status.key, slot, result.samples);
};

