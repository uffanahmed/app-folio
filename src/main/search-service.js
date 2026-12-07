const fs = require('node:fs/promises');
const path = require('node:path');

const MATCH_MODES = ['contains', 'exact', 'startsWith', 'endsWith', 'notContains', 'wildcard', 'regex'];
// Without deep search only the current folder and the folders directly inside it are searched.
const SHALLOW_DEPTH = 1;
const MAX_RESULTS = 5000;
const BATCH_SIZE = 50;
const PROGRESS_INTERVAL_MS = 120;
// Large generated folders that rarely contain what people are looking for.
const SKIPPED_DIRS = new Set(['node_modules', '.git', '.Trash']);

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function normalizeOptions(raw = {}) {
  return {
    query: typeof raw.query === 'string' ? raw.query.trim() : '',
    mode: MATCH_MODES.includes(raw.mode) ? raw.mode : 'contains',
    caseSensitive: raw.caseSensitive === true,
    folders: raw.folders !== false,
    files: raw.files !== false,
    hiddenFolders: raw.hiddenFolders === true,
    hiddenFiles: raw.hiddenFiles === true,
    deep: raw.deep === true,
    extensions: Array.isArray(raw.extensions)
      ? [...new Set(raw.extensions.filter((ext) => typeof ext === 'string').map((ext) => ext.toLowerCase().replace(/^\./, '')))]
      : [],
  };
}

// Returns a name predicate, or throws for an invalid regular expression.
function buildNameMatcher({ query, mode, caseSensitive }) {
  if (!query) return () => true;
  if (mode === 'regex') {
    const re = new RegExp(query, caseSensitive ? '' : 'i');
    return (name) => re.test(name);
  }
  if (mode === 'wildcard') {
    const pattern = query.split('*').map((part) => part.split('?').map(escapeRegex).join('.')).join('.*');
    const re = new RegExp(`^${pattern}$`, caseSensitive ? '' : 'i');
    return (name) => re.test(name);
  }
  const needle = caseSensitive ? query : query.toLowerCase();
  const fold = (name) => (caseSensitive ? name : name.toLowerCase());
  switch (mode) {
    case 'exact':
      return (name) => fold(name) === needle;
    case 'startsWith':
      return (name) => fold(name).startsWith(needle);
    case 'endsWith':
      return (name) => fold(name).endsWith(needle);
    case 'notContains':
      return (name) => !fold(name).includes(needle);
    default:
      return (name) => fold(name).includes(needle);
  }
}

// Decides whether a single directory entry is a result.
function buildEntryMatcher(options) {
  const matchesName = buildNameMatcher(options);
  const extensions = new Set(options.extensions);
  return ({ name, isDirectory }) => {
    const hidden = name.startsWith('.');
    if (isDirectory) {
      // A type filter only describes files, so folders drop out once one is chosen.
      if (!options.folders || extensions.size > 0) return false;
      if (hidden && !options.hiddenFolders) return false;
      return matchesName(name);
    }
    if (!options.files) return false;
    if (hidden && !options.hiddenFiles) return false;
    if (extensions.size > 0 && !extensions.has(path.extname(name).slice(1).toLowerCase())) return false;
    return matchesName(name);
  };
}

const toResult = (dir, dirent, stats) => ({
  name: dirent.name,
  path: path.join(dir, dirent.name),
  isDirectory: dirent.isDirectory(),
  isSymlink: dirent.isSymbolicLink(),
  size: stats?.size ?? 0,
  modifiedMs: stats?.mtimeMs ?? 0,
  createdMs: stats?.birthtimeMs ?? 0,
  accessedMs: stats?.atimeMs ?? 0,
  extension: dirent.isDirectory() ? '' : path.extname(dirent.name).slice(1).toLowerCase(),
});

/**
 * Walks `root` breadth-first and reports matches in batches.
 * `onBatch(results, progress)` is called as results arrive; the returned promise resolves with a summary.
 * Call `signal.cancelled = true` to stop early.
 */
async function runSearch(root, rawOptions, { onBatch, signal = {} }) {
  const options = normalizeOptions(rawOptions);
  const matches = buildEntryMatcher(options);
  const maxDepth = options.deep ? Infinity : SHALLOW_DEPTH;
  const queue = [{ dir: path.resolve(root), depth: 0 }];
  const progress = { scannedFolders: 0, scannedItems: 0, found: 0, currentFolder: root, pendingFolders: 0 };
  let batch = [];
  let lastFlush = Date.now();
  let truncated = false;

  const flush = (force = false) => {
    if (!force && batch.length < BATCH_SIZE && Date.now() - lastFlush < PROGRESS_INTERVAL_MS) return;
    progress.pendingFolders = queue.length;
    onBatch(batch, { ...progress });
    batch = [];
    lastFlush = Date.now();
  };

  while (queue.length > 0 && !signal.cancelled) {
    const { dir, depth } = queue.shift();
    progress.currentFolder = dir;
    let dirents;
    try {
      dirents = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      // Unreadable folders (permissions, removed mid-search) are skipped.
      continue;
    }
    progress.scannedFolders += 1;

    for (const dirent of dirents) {
      if (signal.cancelled) break;
      progress.scannedItems += 1;
      const isDirectory = dirent.isDirectory();
      const hidden = dirent.name.startsWith('.');

      if (matches({ name: dirent.name, isDirectory })) {
        let stats = null;
        try {
          stats = await fs.stat(path.join(dir, dirent.name));
        } catch {
          // Broken links still show up, just without metadata.
        }
        batch.push(toResult(dir, dirent, stats));
        progress.found += 1;
        if (progress.found >= MAX_RESULTS) {
          truncated = true;
          signal.cancelled = true;
          break;
        }
      }

      // Symlinked folders aren't followed, which avoids loops.
      const descend = isDirectory
        && depth < maxDepth
        && !SKIPPED_DIRS.has(dirent.name)
        && (!hidden || options.hiddenFolders);
      if (descend) queue.push({ dir: path.join(dir, dirent.name), depth: depth + 1 });
    }
    flush();
  }

  flush(true);
  return { ...progress, truncated, cancelled: signal.cancelled && !truncated };
}

module.exports = { runSearch, buildNameMatcher, buildEntryMatcher, normalizeOptions, MATCH_MODES, MAX_RESULTS };
