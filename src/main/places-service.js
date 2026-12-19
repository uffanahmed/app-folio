const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');

const isMac = process.platform === 'darwin';
const VOLUMES_DIR = '/Volumes';
const RECENT_DAYS = 30;
const RECENT_LIMIT = 200;
const LAST_USED_MARKER = '   kMDItemLastUsedDate = ';

// Files opened through Folio; merged into Recents so it also works without Spotlight.
const openedFiles = new Map();

const run = (cmd, args) =>
  new Promise((resolve) => {
    execFile(cmd, args, { maxBuffer: 16 * 1024 * 1024, timeout: 10000 }, (error, stdout) => resolve(error ? '' : stdout));
  });

const exists = async (target) => {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
};

const computerName = async () => (isMac ? (await run('scutil', ['--get', 'ComputerName'])).trim() : '') || os.hostname();

// "Shared" in the sidebar points at the folder every user on the Mac can read and write.
const sharedFolder = async () => {
  const candidate = isMac ? '/Users/Shared' : '';
  return candidate && (await exists(candidate)) ? candidate : null;
};

const listVolumes = async () => {
  let names = [];
  try {
    names = await fsp.readdir(VOLUMES_DIR);
  } catch {
    return [];
  }
  const volumes = await Promise.all(
    names.filter((name) => !name.startsWith('.')).map(async (name) => {
      const mount = path.join(VOLUMES_DIR, name);
      let real = mount;
      try {
        real = await fsp.realpath(mount);
      } catch {
        return null;
      }
      const isStartup = real === '/';
      return { id: `volume:${name}`, name, path: isStartup ? '/' : mount, icon: isStartup ? 'drive' : 'externalDrive', ejectable: !isStartup };
    }),
  );
  return volumes.filter(Boolean).sort((a, b) => Number(a.ejectable) - Number(b.ejectable) || a.name.localeCompare(b.name));
};

// Mirrors Finder's Locations section: iCloud Drive, this computer, its volumes and the network.
async function listLocations() {
  const home = os.homedir();
  const locations = [];
  const iCloud = path.join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
  if (isMac && (await exists(iCloud))) locations.push({ id: 'icloud', name: 'iCloud Drive', path: iCloud, icon: 'cloud' });
  locations.push({ id: 'computer', name: await computerName(), path: isMac ? VOLUMES_DIR : '/', icon: 'computer' });

  const volumes = isMac ? await listVolumes() : [{ id: 'volume:root', name: 'File System', path: '/', icon: 'drive' }];
  locations.push(...volumes);
  if (isMac && (await exists('/Network'))) locations.push({ id: 'network', name: 'Network', path: '/Network', icon: 'network' });
  return locations;
}

const isRecentCandidate = (filePath) => !/\/\.|\/Library\//.test(filePath);

// Finder's standard tags. Only these names are accepted, so they are safe to put in a Spotlight query.
const TAG_NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Gray'];
const TAG_LIMIT = 500;

// Builds the file-list row for a path; returns null when it is missing or a skipped folder.
const statEntry = async (filePath, accessedMs, { includeDirectories = false } = {}) => {
  try {
    const stats = await fsp.stat(filePath);
    if (stats.isDirectory() && !includeDirectories) return null;
    return {
      name: path.basename(filePath),
      path: filePath,
      isDirectory: stats.isDirectory(),
      isSymlink: false,
      size: stats.size,
      modifiedMs: stats.mtimeMs,
      createdMs: stats.birthtimeMs,
      accessedMs: accessedMs || stats.atimeMs,
      extension: stats.isDirectory() ? '' : path.extname(filePath).slice(1).toLowerCase(),
    };
  } catch {
    return null;
  }
};

// "2024-05-01 10:00:00 +0000" -> epoch ms
const parseSpotlightDate = (text) => {
  const match = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)$/.exec(text.trim());
  return match ? Date.parse(`${match[1]}T${match[2]}${match[3]}:${match[4]}`) : NaN;
};

const spotlightRecents = async () => {
  if (!isMac) return [];
  const query = `kMDItemLastUsedDate >= $time.today(-${RECENT_DAYS}) && kMDItemContentType != "public.folder"`;
  const output = await run('mdfind', ['-onlyin', os.homedir(), '-attr', 'kMDItemLastUsedDate', query]);
  return output.split('\n').flatMap((line) => {
    const at = line.lastIndexOf(LAST_USED_MARKER);
    if (at < 0) return [];
    const usedMs = parseSpotlightDate(line.slice(at + LAST_USED_MARKER.length));
    return [{ path: line.slice(0, at), usedMs: Number.isFinite(usedMs) ? usedMs : 0 }];
  });
};

// Recently used files, newest first. "Date Last Opened" holds the last-used time.
async function listRecents() {
  const byPath = new Map();
  [...(await spotlightRecents()), ...[...openedFiles].map(([p, usedMs]) => ({ path: p, usedMs }))].forEach((item) => {
    if (!isRecentCandidate(item.path)) return;
    if ((byPath.get(item.path) ?? -1) < item.usedMs) byPath.set(item.path, item.usedMs);
  });
  const newest = [...byPath].sort((a, b) => b[1] - a[1]).slice(0, RECENT_LIMIT);
  const entries = await Promise.all(newest.map(([filePath, usedMs]) => statEntry(filePath, usedMs)));
  return entries.filter(Boolean);
}

// Files and folders carrying a Finder tag, searched across the home folder.
async function listTagged(tag) {
  if (!TAG_NAMES.includes(tag)) throw new Error(`Unknown tag “${tag}”.`);
  const output = await run('mdfind', ['-onlyin', os.homedir(), `kMDItemUserTags == "${tag}"`]);
  const filePaths = output.split('\n').filter((line) => line && isRecentCandidate(line)).slice(0, TAG_LIMIT);
  const entries = await Promise.all(filePaths.map((filePath) => statEntry(filePath, 0, { includeDirectories: true })));
  return entries.filter(Boolean);
}

async function rememberOpened(filePath) {
  try {
    if ((await fsp.stat(filePath)).isFile()) openedFiles.set(filePath, Date.now());
  } catch {
    // Missing files are simply not remembered.
  }
}

async function ejectVolume(mountPath) {
  if (!mountPath.startsWith(`${VOLUMES_DIR}/`)) throw new Error('Only mounted volumes can be ejected.');
  await new Promise((resolve, reject) => {
    execFile(isMac ? 'diskutil' : 'umount', isMac ? ['eject', mountPath] : [mountPath], (error, _stdout, stderr) =>
      error ? reject(new Error(String(stderr || error.message).trim())) : resolve(),
    );
  });
}

// Calls onChange (debounced) whenever a volume is mounted or ejected.
function watchVolumes(onChange) {
  if (!isMac) return () => {};
  let timer = null;
  try {
    const watcher = fs.watch(VOLUMES_DIR, () => {
      clearTimeout(timer);
      timer = setTimeout(onChange, 400);
    });
    return () => watcher.close();
  } catch {
    return () => {};
  }
}

module.exports = {
  parseSpotlightDate,
  listLocations,
  listRecents,
  listTagged,
  TAG_NAMES,
  sharedFolder,
  rememberOpened,
  ejectVolume,
  watchVolumes,
};
