import { state } from '../state.js';
import { mediaKind, mediaUrl } from '../utils/media.js';
import { resolveIconPath } from '../utils/icon-resolver.js';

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
const createEmojiGlyph = (entry) => {
  const glyph = document.createElement('span');
  glyph.className = 'glyph';
  glyph.textContent = GLYPHS[mediaKind(entry)];
  return glyph;
};

// Uses the selected icon set when it has an icon for this entry, otherwise the emoji glyph.
export const createGlyph = (entry) => {
  const iconPath = resolveIconPath(entry, state.activeIconSet, state.defaultIconSet);
  if (!iconPath) return createEmojiGlyph(entry);

  const img = document.createElement('img');
  img.className = 'glyph glyph-img';
  img.alt = '';
  img.draggable = false;
  img.addEventListener('error', () => img.replaceWith(createEmojiGlyph(entry)), { once: true });
  img.src = mediaUrl(iconPath);
  return img;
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
