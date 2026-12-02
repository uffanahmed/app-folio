import { mediaKind, mediaUrl } from '../utils/media.js';

const GLYPHS = {
  folder: '📁',
  image: '🖼️',
  video: '🎬',
  audio: '🎵',
  pdf: '📕',
  text: '📝',
  file: '📄',
};

// Native QuickLook/IconServices calls are avoided because they crash on macOS 26.
// Previews are plain <img>/<video> elements served through media://.
// The glyph stays visible until the media loads, so unsupported files keep their icon.
export const createGlyph = (entry) => {
  const glyph = document.createElement('span');
  glyph.className = 'glyph';
  glyph.textContent = GLYPHS[mediaKind(entry)];
  return glyph;
};

export const createPreview = (li, entry) => {
  const kind = mediaKind(entry);
  if (kind !== 'image' && kind !== 'video') return null;

  const media = document.createElement(kind === 'video' ? 'video' : 'img');
  media.className = 'preview';
  media.draggable = false;

  const markLoaded = () => li.classList.add('has-preview');
  const removeOnFailure = () => media.remove();

  if (kind === 'video') {
    Object.assign(media, { muted: true, preload: 'metadata', playsInline: true });
    media.addEventListener('loadeddata', markLoaded, { once: true });
    media.addEventListener('error', removeOnFailure, { once: true });
    media.src = `${mediaUrl(entry.path)}#t=0.1`;
  } else {
    media.alt = '';
    media.loading = 'lazy';
    media.addEventListener('load', markLoaded, { once: true });
    media.addEventListener('error', removeOnFailure, { once: true });
    media.src = mediaUrl(entry.path);
  }
  return media;
};
