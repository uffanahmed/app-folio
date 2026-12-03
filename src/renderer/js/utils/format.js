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

export const isInside = (child, root) => child === root || child.startsWith(root === '/' ? '/' : `${root}/`);

// Folders from root down to the parent of dirPath (empty when dirPath is the root).
export const ancestorDirs = (dirPath, root) => {
  const dirs = [];
  let current = dirPath;
  while (current !== root) {
    const parent = parentOf(current);
    if (parent === current) break;
    dirs.unshift(parent);
    current = parent;
  }
  return dirs;
};
