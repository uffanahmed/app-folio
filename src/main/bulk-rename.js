const fs = require('node:fs/promises');
const path = require('node:path');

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
  if (rules.removeDigits) name = name.replace(/\d/g, '');
  if (rules.removeSymbols) name = name.replace(/[^\p{L}\p{N}\s]/gu, '');
  if (rules.removeAccents) name = name.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
  if (rules.trim) name = name.trim();
  if (rules.caseMode === 'lower') name = name.toLocaleLowerCase();
  if (rules.caseMode === 'upper') name = name.toLocaleUpperCase();
  if (rules.caseMode === 'title') name = name.toLocaleLowerCase().replace(/(^|[\s_\-])(\p{L})/gu, (_, sep, c) => sep + c.toLocaleUpperCase());
  if (rules.caseMode === 'sentence') name = name.toLocaleLowerCase().replace(/\p{L}/u, (c) => c.toLocaleUpperCase());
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
    const parent = path.basename(path.dirname(entry.path));
    name = rules.parentMode === 'prefix' ? parent + String(rules.parentSeparator ?? '') + name : name + String(rules.parentSeparator ?? '') + parent;
  }
  if (rules.dateMode && rules.dateMode !== 'none') {
    const date = new Date(rules.dateType === 'modified' ? entry.modifiedMs : entry.createdMs);
    if (!Number.isFinite(date.getTime())) throw new Error('Date is unavailable.');
    const year = String(date.getFullYear());
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const parts = rules.dateFormat === 'dmy' ? [day, month, year] : rules.dateFormat === 'mdy' ? [month, day, year] : [year, month, day];
    const part = parts.join('-');
    name = rules.dateMode === 'prefix' ? part + String(rules.dateSeparator ?? '') + name : name + String(rules.dateSeparator ?? '') + part;
  }
  if (rules.numberMode && rules.numberMode !== 'none') {
    const value = number(rules.numberStart, 1) + index * number(rules.numberStep, 1);
    const text = String(value).padStart(Math.min(number(rules.numberPad), 20), '0');
    name = rules.numberMode === 'prefix' ? text + String(rules.numberSeparator ?? '') + name : name + String(rules.numberSeparator ?? '') + text;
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
      createdMs: stat.birthtimeMs, modifiedMs: stat.mtimeMs, dev: stat.dev, ino: stat.ino };
  }));
}

async function preview(entries, rules) {
  const mask = String(rules.filterMask ?? '').trim();
  const pattern = mask ? new RegExp(
    rules.filterRegex ? mask : `^${mask.split('*').map((part) => part.split('?').map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.')).join('.*')}$`,
    rules.filterCase ? '' : 'i',
  ) : null;
  const filtered = entries.filter((entry) => (entry.isDirectory ? rules.filterFolders !== false : rules.filterFiles !== false)
    && (rules.filterHidden !== false || !entry.name.startsWith('.')) && (!pattern || pattern.test(entry.name)));
  const rows = filtered.map((entry, index) => {
    const after = renameName(entry, rules, index);
    return { ...entry, after, error: validName(after) ? '' : 'Enter a valid filename.' };
  });
  const targets = new Map();
  for (const row of rows) {
    const key = `${path.dirname(row.path)}\0${fold(row.after)}`;
    if (targets.has(key)) {
      row.error = 'Multiple items have the same destination.';
      targets.get(key).error = row.error;
    } else targets.set(key, row);
    if (!row.error && row.after !== row.name) {
      try {
        const stat = await fs.lstat(path.join(path.dirname(row.path), row.after));
        const names = await fs.readdir(path.dirname(row.path));
        if (names.includes(row.after) || stat.dev !== row.dev || stat.ino !== row.ino) {
          row.error = 'An item with this name already exists.';
        }
      } catch (error) {
        if (error.code !== 'ENOENT') row.error = `Cannot check destination: ${error.message}`;
      }
    }
  }
  return rows;
}

async function run(entries, rules, onProgress = () => {}) {
  const rows = await preview(entries, rules);
  if (rows.some((row) => row.error)) throw new Error('Resolve all filename conflicts before renaming.');
  const changed = rows.filter((row) => row.after !== row.name);
  const errors = [];
  let count = 0;
  for (const [index, row] of changed.entries()) {
    const target = path.join(path.dirname(row.path), row.after);
    let placeholder;
    try {
      const current = await fs.lstat(row.path);
      if (current.dev !== row.dev || current.ino !== row.ino) throw new Error('The original item has changed.');
      let sameItem = false;
      if (fold(row.name) === fold(row.after)) {
        try {
          const existing = await fs.lstat(target);
          if (existing.dev !== row.dev || existing.ino !== row.ino) throw new Error('The destination already exists.');
          if ((await fs.readdir(path.dirname(row.path))).includes(row.after)) throw new Error('The destination already exists.');
          sameItem = true;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      if (sameItem) {
        await fs.rename(row.path, target);
      } else {
        if (current.isDirectory()) await fs.mkdir(target);
        else {
          const handle = await fs.open(target, 'wx');
          await handle.close();
        }
        placeholder = await fs.lstat(target);
        await fs.rename(row.path, target);
        placeholder = null;
      }
      count += 1;
    } catch (error) {
      errors.push({ path: row.path, message: error.message });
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

module.exports = { renameName, loadEntries, preview, run };
