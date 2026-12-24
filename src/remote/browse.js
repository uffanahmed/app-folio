const fs = require('node:fs/promises');
const path = require('node:path');

const KIND_BY_EXTENSION = {
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', webp: 'image', heic: 'image', bmp: 'image', tif: 'image', tiff: 'image', svg: 'image',
  mp4: 'video', mov: 'video', m4v: 'video', webm: 'video', mkv: 'video', avi: 'video',
  mp3: 'audio', m4a: 'audio', wav: 'audio', aac: 'audio', flac: 'audio', ogg: 'audio',
  pdf: 'pdf',
  txt: 'text', md: 'text', json: 'text', log: 'text', csv: 'text', js: 'text', ts: 'text', css: 'text', html: 'text',
};

const MIME_BY_EXTENSION = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml',
  heic: 'image/heic', tif: 'image/tiff', tiff: 'image/tiff',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg',
  pdf: 'application/pdf', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', json: 'application/json',
  log: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', js: 'text/plain; charset=utf-8', ts: 'text/plain; charset=utf-8',
  css: 'text/plain; charset=utf-8', html: 'text/plain; charset=utf-8',
};

const extensionOf = (name) => path.extname(name).slice(1).toLowerCase();
const kindOf = (name, isDirectory) => (isDirectory ? 'folder' : KIND_BY_EXTENSION[extensionOf(name)] ?? 'file');
const mimeOf = (name) => MIME_BY_EXTENSION[extensionOf(name)] ?? 'application/octet-stream';

async function describeDirent(dirPath, dirent) {
  const full = path.join(dirPath, dirent.name);
  const stats = await fs.stat(full).catch(() => null);
  const isDirectory = stats ? stats.isDirectory() : dirent.isDirectory();
  return {
    name: dirent.name,
    path: full,
    isDirectory,
    kind: kindOf(dirent.name, isDirectory),
    size: stats?.size ?? 0,
    modifiedMs: stats?.mtimeMs ?? 0,
    createdMs: stats?.birthtimeMs ?? 0,
  };
}

// Lists entries of a directory the caller has already authorized. Hidden dotfiles stay out unless the caller opts in.
async function listDirectory(dirPath, { showHidden = false } = {}) {
  const dirents = await fs.readdir(dirPath, { withFileTypes: true });
  const entries = await Promise.all(
    dirents.filter((dirent) => showHidden || !dirent.name.startsWith('.')).map((dirent) => describeDirent(dirPath, dirent)),
  );
  return entries.sort((a, b) => (a.isDirectory === b.isDirectory ? a.name.localeCompare(b.name) : a.isDirectory ? -1 : 1));
}

// Breadth-first name search below a folder the caller has authorized. Symlinked folders are not followed, and fixed limits
// keep a very large tree from stalling the server.
async function searchDirectory(rootDir, query, { showHidden = false, limit = 300, maxVisits = 2000 } = {}) {
  const needle = query.toLowerCase();
  const matches = [];
  const queue = [rootDir];
  let visits = 0;
  while (queue.length && matches.length < limit && visits < maxVisits) {
    const dir = queue.shift();
    visits += 1;
    const dirents = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const dirent of dirents) {
      if (!showHidden && dirent.name.startsWith('.')) continue;
      if (dirent.name.toLowerCase().includes(needle) && matches.length < limit) {
        matches.push(await describeDirent(dir, dirent));
      }
      if (dirent.isDirectory()) queue.push(path.join(dir, dirent.name));
    }
  }
  return matches.sort((a, b) => (a.isDirectory === b.isDirectory ? a.name.localeCompare(b.name) : a.isDirectory ? -1 : 1));
}

// Parses "bytes=start-end" (single range only). Returns null when the header is absent or malformed.
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (match[1] === '' && match[2] === '')) return null;
  let start;
  let end;
  if (match[1] === '') {
    const suffix = Number(match[2]);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start > end || start >= size) return null;
  return { start, end };
}

module.exports = { listDirectory, searchDirectory, parseRange, mimeOf, kindOf, extensionOf };
