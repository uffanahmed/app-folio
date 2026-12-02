import { IMAGE_EXTENSIONS } from '../config.js';
import { state } from '../state.js';
import { fileUrl } from '../utils/format.js';

// Image files show their own pixels in thumbnail view. Everything else shows a glyph.
// Native QuickLook/IconServices calls are avoided because they crash on macOS 26.
export const applyPreview = (li) => {
  const entry = state.byPath.get(li.dataset.path);
  if (!entry) return;
  const img = li.querySelector('img.preview');
  const showImage =
    state.viewMode === 'thumbnails' && !entry.isDirectory && IMAGE_EXTENSIONS.test(entry.name);

  img.hidden = !showImage;
  li.querySelector('.glyph').hidden = showImage;
  if (showImage) img.src = fileUrl(entry.path);
  else img.removeAttribute('src');
};
