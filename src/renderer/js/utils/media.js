import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, AUDIO_EXTENSIONS, PDF_EXTENSIONS, TEXT_EXTENSIONS } from '../config.js';

// Each segment is encoded so names with spaces, #, or ? resolve correctly.
export const mediaUrl = (filePath) =>
  'media://local' + filePath.split('/').map(encodeURIComponent).join('/');

export const mediaKind = (entry) => {
  if (entry.isDirectory) return 'folder';
  const { name } = entry;
  if (IMAGE_EXTENSIONS.test(name)) return 'image';
  if (VIDEO_EXTENSIONS.test(name)) return 'video';
  if (AUDIO_EXTENSIONS.test(name)) return 'audio';
  if (PDF_EXTENSIONS.test(name)) return 'pdf';
  if (TEXT_EXTENSIONS.test(name)) return 'text';
  return 'file';
};
