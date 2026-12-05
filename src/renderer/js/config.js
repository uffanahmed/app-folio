export const VIEW_MODES = ['list', 'icons', 'thumbnails', 'gallery', 'columns'];
export const THUMB_SIZES = [64, 96, 128, 192, 256];
export const DEFAULT_VIEW_MODE = 'list';
export const DEFAULT_THUMB_SIZE = 128;

export const STORAGE_KEYS = {
  viewMode: 'appfolio.viewMode',
  thumbSize: 'appfolio.thumbSize',
  infoOpen: 'appfolio.infoOpen',
  sidebarWidth: 'appfolio.sidebarWidth',
  infoPanelWidth: 'appfolio.infoPanelWidth',
};

export const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;
export const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm)$/i;
export const AUDIO_EXTENSIONS = /\.(mp3|m4a|wav|ogg|flac)$/i;
export const PDF_EXTENSIONS = /\.pdf$/i;
export const TEXT_EXTENSIONS = /\.(txt|md|json|js|ts|css|html|log|csv|yml|yaml|xml|sh|py|swift)$/i;
// Text is only previewed up to this size so Quick Look stays responsive.
export const TEXT_PREVIEW_LIMIT = 256 * 1024;
