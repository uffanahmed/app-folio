import { mediaKind, mediaUrl } from '../utils/media.js';
import { createGlyph } from './previews.js';

// Big preview used by the gallery stage, column preview and info panel.
// Images and videos render directly; everything else shows its (icon set) glyph.
export const createLargePreview = (entry, { playable = false } = {}) => {
  const kind = mediaKind(entry);
  const frame = document.createElement('div');
  frame.className = 'large-preview';

  const glyph = createGlyph(entry);
  glyph.classList.add('glyph-large');

  if (kind !== 'image' && kind !== 'video') {
    frame.append(glyph);
    return frame;
  }

  const media = document.createElement(kind === 'video' ? 'video' : 'img');
  media.className = 'large-media';
  media.draggable = false;
  if (kind === 'video') {
    Object.assign(media, { muted: !playable, controls: playable, preload: 'metadata', playsInline: true });
    media.src = playable ? mediaUrl(entry.path) : `${mediaUrl(entry.path)}#t=0.1`;
  } else {
    media.alt = '';
    media.src = mediaUrl(entry.path);
  }
  // Keep the glyph until the media is known to be decodable.
  media.addEventListener('error', () => media.replaceWith(glyph), { once: true });
  frame.append(media);
  return frame;
};

export const kindLabel = (entry) => {
  const kind = mediaKind(entry);
  if (kind === 'folder') return 'Folder';
  const ext = (entry.extension || '').toUpperCase();
  const names = { image: 'Image', video: 'Video', audio: 'Audio', pdf: 'PDF document', text: 'Text document' };
  if (names[kind]) return ext && kind !== 'pdf' ? `${ext} ${names[kind].toLowerCase()}` : names[kind];
  return ext ? `${ext} file` : 'Document';
};
