const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_ENTRIES = 20000;

async function compareFolders(left, right, { showHidden = false } = {}) {
  if (![left, right].every((root) => typeof root === 'string' && path.isAbsolute(root))) {
    throw new TypeError('Choose two absolute folder paths.');
  }
  [left, right] = await Promise.all([fs.realpath(left), fs.realpath(right)]);
  if (left === right) throw new Error('Choose two different folders.');
  const rows = [];
  let scanned = 0;
  const pending = [''];
  const read = async (root, relative) => new Map(
    (await fs.readdir(path.join(root, relative), { withFileTypes: true }))
      .filter((entry) => showHidden || !entry.name.startsWith('.')).map((entry) => [entry.name, entry]),
  );
  while (pending.length) {
    const parent = pending.pop();
    const [a, b] = await Promise.all([read(left, parent), read(right, parent)]);
    for (const name of new Set([...a.keys(), ...b.keys()])) {
      if (++scanned > MAX_ENTRIES) throw new Error('Comparison exceeds 20,000 entries. Choose smaller folders.');
      const source = a.get(name);
      const target = b.get(name);
      const relative = path.join(parent, name);
      const regular = (entry) => !entry || entry.isFile() || entry.isDirectory();
      if (!regular(source) || !regular(target)) {
        rows.push({ relative, status: 'unsupported' });
      } else if (!source || !target) {
        rows.push({ relative, status: source ? 'left' : 'right', copyable: (source ?? target).isFile() });
      } else if (source.isDirectory() && target.isDirectory()) {
        pending.push(relative);
      } else if (source.isFile() && target.isFile()) {
        const [l, r] = await Promise.all([fs.lstat(path.join(left, relative)), fs.lstat(path.join(right, relative))]);
        if (!l.isFile() || !r.isFile()) rows.push({ relative, status: 'unsupported' });
        else if (l.size !== r.size || Math.abs(l.mtimeMs - r.mtimeMs) >= 1) rows.push({ relative, status: 'changed' });
      } else {
        rows.push({ relative, status: 'conflict' });
      }
    }
  }
  rows.sort((a, b) => a.relative.localeCompare(b.relative, undefined, { numeric: true }));
  return { left, right, rows };
}

module.exports = { compareFolders };
