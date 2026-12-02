export const formatSize = (bytes) => {
  if (bytes === 0) return '--';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
};

export const formatDate = (ms) => (ms ? new Date(ms).toLocaleString() : '--');

export const parentOf = (p) => {
  const trimmed = p.replace(/\/+$/, '');
  const idx = trimmed.lastIndexOf('/');
  return idx <= 0 ? '/' : trimmed.slice(0, idx);
};

// Encodes each segment so names with spaces, #, or ? resolve as file URLs.
export const fileUrl = (filePath) => 'file://' + filePath.split('/').map(encodeURIComponent).join('/');
