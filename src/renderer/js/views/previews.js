import { state } from '../state.js';
import { videoPreviewSettings } from '../settings.js';
import { mediaKind, mediaUrl } from '../utils/media.js';
import { resolveIconPath } from '../utils/icon-resolver.js';
import { loadPreviewMedia } from '../utils/thumbnail-jobs.js';

const FRAME_INTERVAL_MS = 150;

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

// Previews load only when their item scrolls near the viewport, so large folders cost little until they are seen.
const loadWhenVisible = new WeakMap();
const visibilityObserver = new IntersectionObserver(
  (records) => {
    for (const record of records) {
      if (!record.isIntersecting) continue;
      const load = loadWhenVisible.get(record.target);
      visibilityObserver.unobserve(record.target);
      loadWhenVisible.delete(record.target);
      load?.();
    }
  },
  { rootMargin: '200px' },
);

// Images and videos show a cached JPEG (for videos, the frame at about 11%). Failures fall back to the glyph.
export const createPreview = (li, entry, { interactive = false } = {}) => {
  const kind = mediaKind(entry);
  if (kind !== 'image' && kind !== 'video') return null;

  const media = document.createElement('img');
  media.className = 'preview';
  media.alt = '';
  media.draggable = false;
  media.addEventListener('load', () => li.classList.add('has-preview'), { once: true });
  media.addEventListener('error', () => media.remove(), { once: true });

  loadWhenVisible.set(media, () => showPreview(li, media, entry, { interactive }));
  visibilityObserver.observe(media);
  return media;
};

// The spinner appears only if generation outlasts a cache hit, so cached items never flicker.
const SPINNER_DELAY_MS = 120;

const startSpinner = (media) => {
  let spinner = null;
  const timer = setTimeout(() => {
    spinner = document.createElement('span');
    spinner.className = 'gen-spinner';
    spinner.setAttribute('role', 'status');
    spinner.setAttribute('aria-label', 'Generating preview');
    media.after(spinner);
  }, SPINNER_DELAY_MS);
  return () => {
    clearTimeout(timer);
    spinner?.remove();
  };
};

const showPreview = async (li, media, entry, { interactive }) => {
  const stopSpinner = startSpinner(media);
  const preview = await loadPreviewMedia(entry);
  if (!preview) {
    stopSpinner();
    // Images can still show the original file if its thumbnail could not be made; videos keep the glyph.
    if (mediaKind(entry) === 'image') media.src = mediaUrl(entry.path);
    else media.remove();
    return;
  }

  media.addEventListener('load', stopSpinner, { once: true });
  media.addEventListener('error', stopSpinner, { once: true });
  media.src = preview.poster;
  const { enabled, mode } = videoPreviewSettings();
  if (!interactive || !enabled || !preview.frames) return;
  if (mode === 'hover') attachHoverFrames(li, media, preview.frames, preview.poster);
  else attachScrub(li, media, preview.frames, preview.poster);
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Decoding every frame up front makes each swap instant.
const preloadFrames = (frames) => {
  frames.forEach((url) => {
    const image = new Image();
    image.src = url;
  });
};

// Hover mode steps through the cached frames one by one while the pointer is over the item.
function attachHoverFrames(li, media, frames, poster) {
  preloadFrames(frames);
  let timer = null;
  let index = 0;
  li.addEventListener('pointerenter', () => {
    index = 0;
    media.src = frames[index];
    timer = setInterval(() => {
      index = (index + 1) % frames.length;
      media.src = frames[index];
    }, FRAME_INTERVAL_MS);
  });
  li.addEventListener('pointerleave', () => {
    clearInterval(timer);
    timer = null;
    media.src = poster;
  });
}

// Scrub mode swaps between the cached frames (0% to 100%) as the pointer moves across the item.
function attachScrub(li, media, frames, poster) {
  preloadFrames(frames);

  const marker = document.createElement('span');
  marker.className = 'scrub-line';
  let ratio = 0;
  let shownIndex = -1;
  let frame = null;
  const showFrame = () => {
    frame = null;
    const index = Math.round(ratio * (frames.length - 1));
    if (index === shownIndex) return;
    shownIndex = index;
    media.src = frames[index];
  };
  li.addEventListener('pointermove', (event) => {
    const { left, width } = media.getBoundingClientRect();
    if (width <= 0) return;
    ratio = clamp((event.clientX - left) / width, 0, 1);
    marker.style.left = `${ratio * 100}%`;
    if (!marker.isConnected) media.after(marker);
    // One swap per animation frame keeps fast pointer movement from queuing work.
    if (frame === null) frame = requestAnimationFrame(showFrame);
  });
  li.addEventListener('pointerleave', () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    marker.remove();
    if (shownIndex !== -1) media.src = poster;
    shownIndex = -1;
  });
}

