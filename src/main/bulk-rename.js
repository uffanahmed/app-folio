const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { applyRenameScript } = require('./bulk-rename-script');

const execFileAsync = promisify(execFile);

const fold = (name) => name.normalize('NFC').toLocaleLowerCase();
const validName = (name) => name && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\0');
const number = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= 1000000 ? parsed : fallback;
};

function renameName(entry, rules, index) {
  const original = entry.name;
  const dot = !entry.isDirectory && original.lastIndexOf('.') > 0 ? original.lastIndexOf('.') : -1;
  let name = dot < 0 ? original : original.slice(0, dot);
  let ext = dot < 0 ? '' : original.slice(dot + 1);
  if (rules.nameMode === 'fixed') name = String(rules.nameValue ?? '');
  if (rules.regexMatch) {
    const flags = `${rules.regexCase ? '' : 'i'}${rules.regexFirst ? '' : 'g'}`;
    const matcher = new RegExp(rules.regexMatch, flags);
    if (rules.regexExtension && !entry.isDirectory && ext) {
      const combined = `${name}.${ext}`.replace(matcher, String(rules.regexWith ?? ''));
      const boundary = combined.lastIndexOf('.');
      name = boundary > 0 ? combined.slice(0, boundary) : combined;
      ext = boundary > 0 ? combined.slice(boundary + 1) : '';
    } else {
      name = name.replace(matcher, String(rules.regexWith ?? ''));
    }
  }
  if (rules.replaceFind) {
    const escaped = String(rules.replaceFind).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const flags = `${rules.replaceCase ? '' : 'i'}${rules.replaceFirst ? '' : 'g'}`;
    name = name.replace(new RegExp(escaped, flags), () => String(rules.replaceWith ?? ''));
  }
  name = name.slice(number(rules.removeFirst));
  const last = number(rules.removeLast);
  if (last) name = name.slice(0, -last);
  if (rules.removeLength) {
    const start = number(rules.removeStart);
    name = name.slice(0, start) + name.slice(start + number(rules.removeLength));
  }
  if (rules.removeChars) {
    const chars = new Set([...String(rules.removeChars)]);
    name = [...name].filter((character) => !chars.has(character)).join('');
  }
  if (rules.removeWords) {
    const words = String(rules.removeWords).split(',').map((word) => word.trim()).filter(Boolean);
    for (const word of words) {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      name = name.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'giu'), '$1');
    }
  }
  if (rules.cropText && rules.cropMode !== 'none') {
    const index = name.indexOf(String(rules.cropText));
    if (index >= 0) {
      name = rules.cropMode === 'before'
        ? name.slice(index + String(rules.cropText).length)
        : name.slice(0, index);
    }
  }
  if (rules.removeDigits) name = name.replace(/\d/g, '');
  if (rules.removeSymbols) name = name.replace(/[^\p{L}\p{N}\s]/gu, '');
  if (rules.removeAccents) name = name.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
  if (rules.trim) name = name.trim();
  if (rules.caseMode === 'lower') name = name.toLocaleLowerCase();
  if (rules.caseMode === 'upper') name = name.toLocaleUpperCase();
  if (rules.caseMode === 'title') name = name.toLocaleLowerCase().replace(/(^|[\s_\-])(\p{L})/gu, (_, sep, c) => sep + c.toLocaleUpperCase());
  if (rules.caseMode === 'sentence') name = name.toLocaleLowerCase().replace(/\p{L}/u, (c) => c.toLocaleUpperCase());
  if (rules.caseMode && rules.caseMode !== 'same' && rules.caseExceptions) {
    const exceptions = new Map(String(rules.caseExceptions).split(',').map((word) => word.trim())
      .filter(Boolean).map((word) => [fold(word), word]));
    name = name.replace(/[\p{L}\p{N}]+/gu, (word) => exceptions.get(fold(word)) ?? word);
  }
  if (rules.translateFrom || rules.translateTo) {
    const from = [...String(rules.translateFrom ?? '')];
    const to = [...String(rules.translateTo ?? '')];
    if (from.length !== to.length || new Set(from).size !== from.length) {
      throw new Error('Character translations need unique source characters and an equal number of replacement characters.');
    }
    const replacements = new Map(from.map((character, i) => [character, to[i]]));
    name = [...name].map((character) => replacements.get(character) ?? character).join('');
  }
  if (rules.partMode && rules.partMode !== 'none') {
    const start = number(rules.partStart);
    const length = number(rules.partLength);
    const part = name.slice(start, start + length);
    if (rules.partMode === 'move') name = name.slice(0, start) + name.slice(start + length);
    const at = Math.min(number(rules.partPosition), name.length);
    name = name.slice(0, at) + part + name.slice(at);
  }
  const position = Math.min(number(rules.insertPosition), name.length);
  if (rules.insert) name = name.slice(0, position) + rules.insert + name.slice(position);
  name = String(rules.prefix ?? '') + name + String(rules.suffix ?? '');
  if (rules.parentMode && rules.parentMode !== 'none') {
    const levels = Math.max(1, Math.min(number(rules.parentLevels, 1), 100));
    let dir = path.dirname(entry.path);
    const parents = [];
    for (let i = 0; i < levels && path.dirname(dir) !== dir; i += 1) {
      parents.unshift(path.basename(dir));
      dir = path.dirname(dir);
    }
    const parent = parents.join(String(rules.parentSeparator ?? ''));
    name = rules.parentMode === 'prefix' ? parent + String(rules.parentSeparator ?? '') + name : name + String(rules.parentSeparator ?? '') + parent;
  }
  if (rules.dateMode && rules.dateMode !== 'none') {
    const date = new Date(rules.dateType === 'modified' ? entry.modifiedMs : entry.createdMs);
    if (!Number.isFinite(date.getTime())) throw new Error('Date is unavailable.');
    const offset = Number(rules.dateOffset ?? 0);
    if (!Number.isSafeInteger(offset) || Math.abs(offset) > 100000) throw new Error('Date offset must be between -100000 and 100000 days.');
    date.setDate(date.getDate() + offset);
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const parts = rules.dateFormat === 'dmy' ? [day, month, year] : rules.dateFormat === 'mdy' ? [month, day, year] : [year, month, day];
    const pattern = rules.dateFormat === 'custom' ? String(rules.dateCustom ?? '') : '';
    if (rules.dateFormat === 'custom' && !pattern) throw new Error('Enter a custom date format.');
    const part = pattern
      ? pattern.replace(/YYYY|YY|MM|DD/g, (token) => ({ YYYY: year, YY: year.slice(-2), MM: month, DD: day })[token])
      : parts.join('-');
    name = rules.dateMode === 'prefix' ? part + String(rules.dateSeparator ?? '') + name : name + String(rules.dateSeparator ?? '') + part;
  }
  if (rules.numberMode && rules.numberMode !== 'none') {
    const value = number(rules.numberStart, 1) + index * number(rules.numberStep, 1);
    const base = number(rules.numberBase, 10);
    if (base < 2 || base > 36) throw new Error('Numbering base must be between 2 and 36.');
    let text = value.toString(base).padStart(Math.min(number(rules.numberPad), 20), '0');
    if (rules.numberCase === 'upper') text = text.toUpperCase();
    const separator = String(rules.numberSeparator ?? '');
    if (rules.numberMode === 'prefix') name = text + separator + name;
    else if (rules.numberMode === 'insert') {
      const at = Math.min(number(rules.numberPosition), name.length);
      name = name.slice(0, at) + text + separator + name.slice(at);
    } else name = name + separator + text;
  }
  if (!entry.isDirectory) {
    if (rules.extensionMode === 'lower') ext = ext.toLocaleLowerCase();
    if (rules.extensionMode === 'upper') ext = ext.toLocaleUpperCase();
    if (rules.extensionMode === 'remove') ext = '';
    if (rules.extensionMode === 'fixed') ext = String(rules.extensionValue ?? '').replace(/^\./, '');
  }
  return name + (ext ? `.${ext}` : '');
}

async function loadEntries(paths) {
  if (!Array.isArray(paths) || paths.length > 2000 || !paths.every((p) => typeof p === 'string' && path.isAbsolute(p))) {
    throw new Error('Select up to 2,000 files or folders.');
  }
  const unique = [...new Set(paths)];
  if (unique.some((item) => unique.some((other) => other !== item && item.startsWith(`${other}${path.sep}`)))) {
    throw new Error('Select either a folder or items inside it, not both.');
  }
  return Promise.all(unique.map(async (target) => {
    const stat = await fs.lstat(target);
    return { path: target, name: path.basename(target), isDirectory: stat.isDirectory(),
      isSymlink: stat.isSymbolicLink(), createdMs: stat.birthtimeMs, modifiedMs: stat.mtimeMs, dev: stat.dev, ino: stat.ino };
  }));
}

function metadataChanges(rules) {
  const permissions = String(rules.permissions ?? '').trim();
  if (permissions && !/^[0-7]{3,4}$/.test(permissions)) throw new Error('Permissions must be an octal mode, such as 644 or 0755.');
  const readDate = (value, label) => {
    if (!value) return null;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw new Error(`${label} is invalid.`);
    return date.getTime();
  };
  const hidden = rules.finderHidden || 'keep';
  if (!['keep', 'hidden', 'visible'].includes(hidden)) throw new Error('Invalid Finder hidden attribute.');
  const locked = rules.finderLocked || 'keep';
  if (!['keep', 'locked', 'unlocked'].includes(locked)) throw new Error('Invalid Finder locked attribute.');
  const createdMs = readDate(rules.timestampCreated, 'Creation date');
  if (process.platform !== 'darwin' && (createdMs !== null || hidden !== 'keep' || locked !== 'keep')) {
    throw new Error('Creation dates and Finder attributes are only supported on macOS.');
  }
  return {
    permissions: permissions ? parseInt(permissions, 8) : null,
    accessedMs: readDate(rules.timestampAccessed, 'Access date'),
    modifiedMs: readDate(rules.timestampModified, 'Modified date'),
    createdMs,
    hidden: hidden === 'keep' ? null : hidden,
    locked: locked === 'keep' ? null : locked,
  };
}

async function applyNativeMetadata(target, metadata) {
  if (metadata.createdMs !== null) {
    const date = new Date(metadata.createdMs);
    const pad = (part) => String(part).padStart(2, '0');
    const formatted = `${pad(date.getMonth() + 1)}/${pad(date.getDate())}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    try {
      await execFileAsync('/usr/bin/SetFile', ['-d', formatted, target]);
    } catch (error) {
      throw new Error(`Could not set creation date (SetFile requires Apple developer tools): ${error.message}`);
    }
  }
  if (metadata.hidden !== null) {
    try {
      await execFileAsync('/usr/bin/chflags', [metadata.hidden === 'hidden' ? 'hidden' : 'nohidden', target]);
    } catch (error) {
      throw new Error(`Could not change Finder hidden attribute: ${error.message}`);
    }
  }
  if (metadata.locked !== null) {
    try {
      await execFileAsync('/usr/bin/chflags', [metadata.locked === 'locked' ? 'uchg' : 'nouchg', target]);
    } catch (error) {
      throw new Error(`Could not change Finder locked attribute: ${error.message}`);
    }
  }
}

const isInside = (parent, child) => {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
};

async function expandEntries(entries, rules) {
  if (!rules.filterSubfolders) return entries;
  const found = [...entries];
  const seen = new Set(entries.map((entry) => entry.path));
  const pending = entries.filter((entry) => entry.isDirectory).map((entry) => ({ ...entry, depth: 0 }));
  const maxDepth = number(rules.filterDepth);
  while (pending.length) {
    const folder = pending.shift();
    if (maxDepth && folder.depth >= maxDepth) continue;
    const current = await fs.lstat(folder.path);
    if (!current.isDirectory() || current.dev !== folder.dev || current.ino !== folder.ino) {
      throw new Error(`Folder changed since selection: ${folder.path}`);
    }
    const children = await fs.readdir(folder.path, { withFileTypes: true });
    children.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const child of children) {
      if (rules.filterHidden === false && child.name.startsWith('.')) continue;
      const target = path.join(folder.path, child.name);
      if (seen.has(target)) continue;
      if (found.length >= 2000) throw new Error('Recursive selection exceeds 2,000 items. Reduce the depth or selection.');
      const [entry] = await loadEntries([target]);
      found.push(entry);
      seen.add(target);
      if (entry.isDirectory) pending.push({ ...entry, depth: folder.depth + 1 });
    }
  }
  return found;
}

async function preview(entries, rules, reviewedRows = null) {
  const metadata = metadataChanges(rules);
  const hasMetadata = Object.values(metadata).some((value) => value !== null);
  const transferMode = rules.destinationMode === 'copy' || rules.destinationMode === 'move' ? rules.destinationMode : null;
  const destination = transferMode ? String(rules.destinationPath ?? '').trim() : '';
  let realDestination;
  if (transferMode) {
    if (!path.isAbsolute(destination)) throw new Error('Choose an absolute destination folder.');
    const stat = await fs.stat(destination);
    if (!stat.isDirectory()) throw new Error('The destination is not a folder.');
    realDestination = await fs.realpath(destination);
  }
  const mask = String(rules.filterMask ?? '').trim();
  const pattern = mask ? new RegExp(
    rules.filterRegex ? mask : `^${mask.split('*').map((part) => part.split('?').map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.')).join('.*')}$`,
    rules.filterCase ? '' : 'i',
  ) : null;
  const matchesLength = (length, min, max) => length >= number(min) && (!number(max) || length <= number(max));
  const filtered = entries.filter((entry) => (entry.isDirectory ? rules.filterFolders !== false : rules.filterFiles !== false)
    && (rules.filterHidden !== false || !entry.name.startsWith('.')) && (!pattern || pattern.test(entry.name))
    && matchesLength(entry.name.length, rules.filterNameMin, rules.filterNameMax)
    && matchesLength(entry.path.length, rules.filterPathMin, rules.filterPathMax));
  const perFolder = new Map();
  const items = filtered.map((entry, index) => {
    let sequence = index;
    if (rules.numberPerFolder) {
      const folder = path.dirname(entry.path);
      sequence = perFolder.get(folder) ?? 0;
      perFolder.set(folder, sequence + 1);
    }
    const cycle = number(rules.numberCycle);
    if (cycle) sequence %= cycle;
    return { entry, after: renameName(entry, rules, sequence) };
  });
  let names = items.map((item) => item.after);
  if (rules.javascript?.trim()) {
    if (reviewedRows) {
      if (reviewedRows.length !== items.length || reviewedRows.some((row, i) => row.path !== items[i].entry.path || typeof row.after !== 'string')) {
        throw new Error('The preview no longer matches the selected items.');
      }
      names = reviewedRows.map((row) => row.after);
    } else {
      names = await applyRenameScript(rules.javascript, items);
    }
  }
  const rows = items.map(({ entry }, index) => {
    const after = names[index];
    const error = !validName(after) ? 'Enter a valid filename.'
      : transferMode && entry.isSymlink ? 'Copy or move of symbolic links is not supported.'
        : hasMetadata && entry.isSymlink ? 'Metadata changes for symbolic links are not supported.' : '';
    return { ...entry, after, destination: transferMode ? destination : path.dirname(entry.path),
      needsUpdate: hasMetadata || Boolean(transferMode), error };
  });
  const targets = new Map();
  for (const row of rows) {
    if (transferMode && row.isDirectory && !row.error) {
      const source = await fs.realpath(row.path);
      if (isInside(source, realDestination)) row.error = 'The destination cannot be inside the source folder.';
      else if (rows.some((other) => other !== row && isInside(row.path, other.path))) {
        row.error = 'Exclude either this folder or its selected descendants when copying or moving.';
      }
    }
    const key = `${row.destination}\0${fold(row.after)}`;
    if (targets.has(key)) {
      row.error = 'Multiple items have the same destination.';
      targets.get(key).error = row.error;
    } else targets.set(key, row);
    if (!row.error && (row.after !== row.name || transferMode)) {
      try {
        const stat = await fs.lstat(path.join(row.destination, row.after));
        const names = await fs.readdir(row.destination);
        if (transferMode || names.includes(row.after) || stat.dev !== row.dev || stat.ino !== row.ino) {
          row.error = 'An item with this name already exists.';
        }
      } catch (error) {
        if (error.code !== 'ENOENT') row.error = `Cannot check destination: ${error.message}`;
      }
    }
  }
  return rows;
}

async function run(entries, rules, onProgress = () => {}, reviewedRows = null) {
  const rows = await preview(entries, rules, reviewedRows);
  if (rows.some((row) => row.error)) throw new Error('Resolve all filename conflicts before renaming.');
  const metadata = metadataChanges(rules);
  const transferMode = rules.destinationMode === 'copy' || rules.destinationMode === 'move' ? rules.destinationMode : null;
  const changed = rows.filter((row) => row.after !== row.name || row.needsUpdate)
    .sort((a, b) => b.path.split(path.sep).length - a.path.split(path.sep).length);
  const errors = [];
  let count = 0;
  for (const [index, row] of changed.entries()) {
    const target = path.join(row.destination, row.after);
    let placeholder;
    let renamed = false;
    try {
      const current = await fs.lstat(row.path);
      if (current.dev !== row.dev || current.ino !== row.ino) throw new Error('The original item has changed.');
      if (row.needsUpdate && current.isSymbolicLink()) throw new Error('Metadata changes for symbolic links are not supported.');
      if (transferMode) {
        if (current.isDirectory()) {
          const source = await fs.realpath(row.path);
          const destination = await fs.realpath(row.destination);
          if (isInside(source, destination)) throw new Error('The destination cannot be inside the source folder.');
          if (transferMode === 'move' && current.dev !== (await fs.stat(destination)).dev) {
            throw new Error('Moving folders across volumes is not supported; copy the folder instead.');
          }
          await fs.mkdir(target);
          placeholder = await fs.lstat(target);
          if (transferMode === 'move') {
            await fs.rename(row.path, target);
            placeholder = null;
            renamed = true;
          } else {
            placeholder = null;
            renamed = true;
            for (const name of await fs.readdir(row.path)) {
              await fs.cp(path.join(row.path, name), path.join(target, name), {
                recursive: true, force: false, errorOnExist: true, preserveTimestamps: true, verbatimSymlinks: true,
              });
            }
            await fs.chmod(target, current.mode & 0o7777);
            await fs.utimes(target, current.atime, current.mtime);
          }
        } else {
          if (!current.isFile()) throw new Error('Copy or move supports regular files and folders only.');
          await fs.copyFile(row.path, target, fs.constants.COPYFILE_EXCL);
          renamed = true;
          await fs.utimes(target, current.atime, current.mtime);
          if (transferMode === 'move') {
            const after = await fs.lstat(row.path);
            if (after.dev !== current.dev || after.ino !== current.ino || after.size !== current.size || after.mtimeMs !== current.mtimeMs || after.ctimeMs !== current.ctimeMs) {
              throw new Error('The source changed during copying; both files were kept.');
            }
            await fs.unlink(row.path);
          }
        }
      } else {
        let sameItem = false;
        if (row.name !== row.after && fold(row.name) === fold(row.after)) {
          try {
            const existing = await fs.lstat(target);
            if (existing.dev !== row.dev || existing.ino !== row.ino) throw new Error('The destination already exists.');
            if ((await fs.readdir(path.dirname(row.path))).includes(row.after)) throw new Error('The destination already exists.');
            sameItem = true;
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
          }
        }
        if (row.name !== row.after && sameItem) {
          await fs.rename(row.path, target);
        } else if (row.name !== row.after) {
          if (current.isDirectory()) await fs.mkdir(target);
          else {
            const handle = await fs.open(target, 'wx');
            await handle.close();
          }
          placeholder = await fs.lstat(target);
          await fs.rename(row.path, target);
          placeholder = null;
        }
        renamed = row.name !== row.after;
      }
      if (metadata.permissions !== null) await fs.chmod(target, metadata.permissions);
      if (metadata.accessedMs !== null || metadata.modifiedMs !== null) {
        const stat = await fs.stat(target);
        await fs.utimes(target, new Date(metadata.accessedMs ?? stat.atimeMs), new Date(metadata.modifiedMs ?? stat.mtimeMs));
      }
      await applyNativeMetadata(target, metadata);
      count += 1;
    } catch (error) {
      errors.push({ path: row.path, message: `${renamed ? `An output exists at "${target}"; ` : ''}${error.message}` });
      if (placeholder) {
        try {
          const current = await fs.lstat(target);
          if (current.dev === placeholder.dev && current.ino === placeholder.ino) {
            if (current.isDirectory()) await fs.rmdir(target);
            else await fs.unlink(target);
          }
        } catch (cleanupError) {
          errors.push({ path: target, message: `Could not remove temporary placeholder: ${cleanupError.message}` });
        }
      }
    }
    onProgress({ done: index + 1, total: changed.length, count, errors });
  }
  return { count, total: changed.length, errors };
}

module.exports = { renameName, loadEntries, expandEntries, preview, run };
