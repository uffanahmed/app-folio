import { state } from '../state.js';
import { videoPreviewSettings } from '../settings.js';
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

export const createPreview = (li, entry, { interactive = false } = {}) => {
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
    if (interactive) attachQuickVideoPreview(li, media);
  } else {
    media.alt = '';
    media.loading = 'lazy';
    media.addEventListener('load', markLoaded, { once: true });
    media.addEventListener('error', removeOnFailure, { once: true });
    media.src = mediaUrl(entry.path);
  }
  return media;
};

const THUMBNAIL_TIME = 0.1;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Hover mode plays muted while the pointer is over the item; scrub mode seeks to the pointer's horizontal position.
function attachQuickVideoPreview(li, media) {
  const { enabled, mode } = videoPreviewSettings();
  if (!enabled) return;

  if (mode === 'hover') {
    li.addEventListener('pointerenter', () => {
      media.play().catch(() => {});
    });
    li.addEventListener('pointerleave', () => {
      media.pause();
      media.currentTime = THUMBNAIL_TIME;
    });
    return;
  }

  // The marker shows where the pointer is on the video's timeline.
  const marker = document.createElement('span');
  marker.className = 'scrub-line';
  let ratio = 0;
  let frame = null;
  const seek = () => {
    frame = null;
    const { duration } = media;
    if (!Number.isFinite(duration) || duration <= 0) return;
    media.currentTime = clamp(ratio * duration, 0, Math.max(0, duration - 0.05));
  };
  li.addEventListener('pointermove', (event) => {
    const { left, width } = media.getBoundingClientRect();
    if (width <= 0) return;
    ratio = clamp((event.clientX - left) / width, 0, 1);
    marker.style.left = `${ratio * 100}%`;
    if (!marker.isConnected) media.after(marker);
    // One seek per animation frame keeps fast pointer movement from queuing decodes.
    if (frame === null) frame = requestAnimationFrame(seek);
  });
  li.addEventListener('pointerleave', () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    marker.remove();
    media.currentTime = THUMBNAIL_TIME;
  });
}

