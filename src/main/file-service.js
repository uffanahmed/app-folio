const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const FAVORITE_FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Movies'];

// `addedIn` is the favorites seed version that introduced the default (see favorites-store.js).
function getFavorites() {
  const home = os.homedir();
  return [
    { name: 'Home', path: home, addedIn: 1 },
    ...FAVORITE_FOLDERS.map((name) => ({ name, path: path.join(home, name), addedIn: 1 })),
    { name: 'Applications', path: '/Applications', addedIn: 2 },
  ];
}

function toEntry(dirPath, dirent, stats) {
  return {
    name: dirent.name,
    path: path.join(dirPath, dirent.name),
    isDirectory: dirent.isDirectory(),
    isSymlink: dirent.isSymbolicLink(),
    size: stats?.size ?? 0,
    modifiedMs: stats?.mtimeMs ?? 0,
    createdMs: stats?.birthtimeMs ?? 0,
    accessedMs: stats?.atimeMs ?? 0,
    extension: dirent.isDirectory() ? '' : path.extname(dirent.name).slice(1).toLowerCase(),
  };
}

async function listDirectory(dirPath, { showHidden = false } = {}) {
  const resolved = path.resolve(dirPath);
  const dirents = await fs.readdir(resolved, { withFileTypes: true });

  const visible = showHidden ? dirents : dirents.filter((d) => !d.name.startsWith('.'));

  const entries = await Promise.all(
    visible.map(async (dirent) => {
      try {
        const stats = await fs.stat(path.join(resolved, dirent.name));
        return toEntry(resolved, dirent, stats);
      } catch {
        // Broken symlinks or files removed mid-read: still list them, without metadata.
        return toEntry(resolved, dirent, null);
      }
    }),
  );

  return { path: resolved, entries };
}

async function statEntry(targetPath) {
  const stats = await fs.stat(targetPath);
  return {
    path: targetPath,
    size: stats.size,
    modifiedMs: stats.mtimeMs,
    createdMs: stats.birthtimeMs,
    accessedMs: stats.atimeMs,
    isDirectory: stats.isDirectory(),
  };
}

// 0o755 -> "rwxr-xr-x"
function formatMode(mode) {
  const flags = ['r', 'w', 'x'];
  return Array.from({ length: 9 }, (_, i) => ((mode >> (8 - i)) & 1 ? flags[i % 3] : '-')).join('');
}

async function getInfo(targetPath) {
  const linkStats = await fs.lstat(targetPath);
  const isSymlink = linkStats.isSymbolicLink();
  const stats = isSymlink ? await fs.stat(targetPath).catch(() => linkStats) : linkStats;
  const isDirectory = stats.isDirectory();

  const info = {
    path: targetPath,
    name: path.basename(targetPath) || targetPath,
    isDirectory,
    isSymlink,
    size: stats.size,
    createdMs: stats.birthtimeMs,
    modifiedMs: stats.mtimeMs,
    accessedMs: stats.atimeMs,
    permissions: formatMode(stats.mode),
    extension: isDirectory ? '' : path.extname(targetPath).slice(1).toLowerCase(),
    itemCount: null,
    linkTarget: null,
  };
  if (isDirectory) info.itemCount = (await fs.readdir(targetPath).catch(() => null))?.length ?? null;
  if (isSymlink) info.linkTarget = await fs.readlink(targetPath).catch(() => null);
  return info;
}

async function createFolder(dirPath) {
  const base = path.join(dirPath, 'New Folder');
  let target = base;
  for (let i = 2; ; i += 1) {
    try {
      await fs.mkdir(target);
      return target;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      target = `${base} ${i}`;
    }
  }
}

async function pathExists(targetPath) {
  try {
    await fs.lstat(targetPath);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
}

// Keeps the original name when free, otherwise Finder-style "name copy.ext", "name copy 2.ext", ...
async function resolveTarget(dirPath, name) {
  const original = path.join(dirPath, name);
  if (!(await pathExists(original))) return original;

  const { name: stem, ext } = path.parse(name);
  for (let i = 1; ; i += 1) {
    const label = i === 1 ? `${stem} copy${ext}` : `${stem} copy ${i}${ext}`;
    const candidate = path.join(dirPath, label);
    if (!(await pathExists(candidate))) return candidate;
  }
}

function assertNotInside(source, destDir) {
  const rel = path.relative(source, destDir);
  const isInside = rel === '' || (rel.split(path.sep)[0] !== '..' && !path.isAbsolute(rel));
  if (isInside) {
    throw new Error(`Cannot copy or move "${path.basename(source)}" into itself`);
  }
}

// Runs one operation per source. Failures are collected so the rest still goes through.
async function transfer(sources, destDir, mode, onTransferred, exactTarget) {
  const errors = [];
  let count = 0;

  for (const source of sources) {
    try {
      const stats = await fs.lstat(source);
      if (stats.isDirectory()) assertNotInside(source, destDir);

      // Moving within the same folder is a no-op, not an error.
      if (mode === 'move' && path.dirname(source) === destDir) continue;
      const target = exactTarget ?? await resolveTarget(destDir, path.basename(source));
      if (mode === 'move') {
        await moveOne(source, target);
      } else if (exactTarget) {
        if (!stats.isFile()) throw new Error('The source is no longer a regular file. Compare the folders again.');
        await fs.copyFile(source, target, fs.constants.COPYFILE_EXCL);
        try {
          await fs.utimes(target, stats.atime, stats.mtime);
        } catch (error) {
          errors.push({ path: source, message: `Copied, but could not preserve dates: ${error.message}` });
        }
      } else {
        await fs.cp(source, target, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
      }
      count += 1;
      await onTransferred?.({ source, target, sourceStats: stats });
    } catch (err) {
      errors.push({ path: source, message: err.message });
    }
  }

  return { count, errors };
}

async function moveOne(source, target) {
  try {
    await fs.rename(source, target);
  } catch (err) {
    // rename() cannot cross volumes; fall back to copy + delete.
    if (err.code !== 'EXDEV') throw err;
    await fs.cp(source, target, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    await fs.rm(source, { recursive: true, force: true });
  }
}

function copyEntries(sources, destDir, onTransferred, exactTarget) {
  return transfer(sources, destDir, 'copy', onTransferred, exactTarget);
}

function moveEntries(sources, destDir, onTransferred) {
  return transfer(sources, destDir, 'move', onTransferred);
}

async function renameEntry(targetPath, newName) {
  const name = String(newName ?? '').trim();
  if (!name || name === '.' || name === '..' || name.includes('/')) {
    throw new Error('Enter a valid name');
  }

  const dest = path.join(path.dirname(targetPath), name);
  if (dest === targetPath) return targetPath;
  if (await pathExists(dest)) throw new Error(`An item named "${name}" already exists`);

  await fs.rename(targetPath, dest);
  return dest;
}

module.exports = {
  getFavorites,
  listDirectory,
  statEntry,
  getInfo,
  createFolder,
  copyEntries,
  moveEntries,
  renameEntry,
  resolveTarget,
};
