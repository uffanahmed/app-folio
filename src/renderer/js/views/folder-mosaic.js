import { api } from '../api.js';
import { state } from '../state.js';
import { MEDIA_SHARE } from '../utils/media.js';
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

// Swaps a folder's icon for a mosaic when 80% or more of its files are pictures or videos.
export const applyFolderMosaic = async (li, entry) => {
  const result = await lookup(entry.path);
  if (!result || result.files === 0 || result.samples.length === 0) return;
  if (result.media / result.files < MEDIA_SHARE) return;
  // The row may have been rebuilt while the lookup was running.
  if (!li.isConnected || li.dataset.path !== entry.path) return;
  li.querySelector('.glyph')?.replaceWith(buildMosaic(result.samples));
};
