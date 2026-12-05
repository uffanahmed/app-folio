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

export const MEDIA_SHARE = 0.8;

// True when at least 80% of the folder's files are pictures or videos.
export const isMediaFolder = (entries) => {
  const files = entries.filter((e) => !e.isDirectory);
  if (files.length === 0) return false;
  const media = files.filter((e) => ['image', 'video'].includes(mediaKind(e))).length;
  return media / files.length >= MEDIA_SHARE;
};
