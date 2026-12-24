const fsp = require('node:fs/promises');
const path = require('node:path');
const { kindOf } = require('./browse');

const MAX_RELATIVE_SEGMENTS = 32;
const MAX_NAME_ATTEMPTS = 1000;
const COPY_OPTIONS = { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true };

// Splits a browser-supplied relative name such as "photos/2024/a.jpg" into safe segments. Returns null when it could escape the target folder.
function splitRelativeName(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return null;
  if (raw.includes('\0') || raw.includes('\\')) return null;
  const segments = raw.split('/');
  if (segments.length > MAX_RELATIVE_SEGMENTS) return null;
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) return null;
  return segments;
}

// "report.pdf" -> "report (2).pdf" -> "report (3).pdf" ...
function nameCandidate(name, index) {
  if (index === 1) return name;
  const ext = path.extname(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  return `${stem} (${index})${ext}`;
}

// Creates a new file without overwriting anything. Returns the chosen name and an open file handle.
async function openAvailableFile(dir, name) {
  for (let index = 1; index <= MAX_NAME_ATTEMPTS; index += 1) {
    const candidate = nameCandidate(name, index);
    try {
      return { name: candidate, handle: await fsp.open(path.join(dir, candidate), 'wx') };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('Could not find a free file name');
}

async function availableDestination(dir, name) {
  for (let index = 1; index <= MAX_NAME_ATTEMPTS; index += 1) {
    const target = path.join(dir, nameCandidate(name, index));
    const taken = await fsp.lstat(target).then(() => true, () => false);
    if (!taken) return target;
  }
  throw new Error('Could not find a free name');
}

// True when `child` is `parent` itself or lives somewhere below it. Both paths must already be resolved.
const isSameOrInside = (child, parent) => child === parent || child.startsWith(parent.endsWith(path.sep) ? parent : parent + path.sep);

// Moves one item to an exact path. Falls back to copy + delete when the source is on another volume.
async function moveEntry(source, target) {
  try {
    await fsp.rename(source, target);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    await fsp.cp(source, target, COPY_OPTIONS);
    await fsp.rm(source, { recursive: true, force: true });
  }
}

// Copies or moves one item into dir, picking a free name. Returns the new path.
async function transferEntry(op, source, dir) {
  const target = await availableDestination(dir, path.basename(source));
  if (op === 'copy') {
    await fsp.cp(source, target, COPY_OPTIONS);
    return target;
  }
  await moveEntry(source, target);
  return target;
}

async function describeEntry(target) {
  const stats = await fsp.stat(target);
  const name = path.basename(target);
  const info = {
    name: name || target,
    path: target,
    isDirectory: stats.isDirectory(),
    kind: kindOf(name, stats.isDirectory()),
    size: stats.isDirectory() ? 0 : stats.size,
    createdMs: stats.birthtimeMs,
    modifiedMs: stats.mtimeMs,
  };
  if (info.isDirectory) {
    const children = await fsp.readdir(target);
    info.items = children.filter((child) => !child.startsWith('.')).length;
  }
  return info;
}

module.exports = {
  splitRelativeName,
  openAvailableFile,
  availableDestination,
  moveEntry,
  transferEntry,
  describeEntry,
  isSameOrInside,
};
