const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { renameName, loadEntries, expandEntries, preview, run } = require('../src/main/bulk-rename');

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'folio-bulk-'));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  await fs.writeFile(path.join(root, 'Photo 01.JPG'), 'first');
  await fs.writeFile(path.join(root, 'Photo 02.JPG'), 'second');
  await fs.mkdir(path.join(root, 'Folder'));
  return root;
}

test('rules combine regex, replacement, case, insertion, dates, numbering and extensions', () => {
  const entry = { name: 'Photo 01.JPG', path: '/albums/Photo 01.JPG', isDirectory: false,
    createdMs: new Date(2024, 0, 5).getTime() };
  assert.equal(renameName(entry, {
    regexMatch: '(\\d+)', regexWith: '[$1]', replaceFind: 'photo', replaceWith: 'Trip',
    removeChars: '[]', caseMode: 'upper', insert: '-', insertPosition: 4,
    parentMode: 'prefix', parentSeparator: '_', dateMode: 'suffix', dateSeparator: '_',
    dateFormat: 'dmy', numberMode: 'suffix', numberStart: 1, numberStep: 2,
    numberPad: 3, numberSeparator: '_', extensionMode: 'lower',
  }, 1), 'albums_TRIP- 01_05-01-2024_003.jpg');
  assert.equal(renameName({ ...entry, name: 'Folder', isDirectory: true }, { extensionMode: 'fixed', extensionValue: 'txt' }, 0), 'Folder');
  assert.equal(renameName(entry, { regexMatch: '\\.JPG$', regexWith: '.png', regexExtension: true }, 0), 'Photo 01.png');
  assert.throws(() => renameName(entry, { regexMatch: '(' }, 0), SyntaxError);
});

test('preview filters items, numbers filtered results, and detects conflicts', async (t) => {
  const root = await fixture(t);
  const entries = await loadEntries(['Photo 01.JPG', 'Photo 02.JPG', 'Folder'].map((name) => path.join(root, name)));
  const rows = await preview(entries, { filterMask: '*.JPG', filterFiles: true, filterFolders: false,
    numberMode: 'suffix', numberStart: 1, numberStep: 1, numberSeparator: ' ' });
  assert.deepEqual(rows.map((item) => item.after), ['Photo 01 1.JPG', 'Photo 02 2.JPG']);
  const conflicts = await preview(entries, { nameMode: 'fixed', nameValue: 'same' });
  assert.ok(conflicts[0].error);
  assert.ok(conflicts[1].error);
  await fs.writeFile(path.join(root, 'Renamed.JPG'), 'keep');
  const existing = await preview([entries[0]], { nameMode: 'fixed', nameValue: 'Renamed' });
  assert.match(existing[0].error, /already exists/);
  await assert.rejects(run([entries[0]], { nameMode: 'fixed', nameValue: 'Renamed' }), /conflicts/);
  assert.equal(await fs.readFile(path.join(root, 'Renamed.JPG'), 'utf8'), 'keep');
});

test('rename runs sequentially for files and folders and reports progress', async (t) => {
  const root = await fixture(t);
  const entries = await loadEntries([path.join(root, 'Photo 01.JPG'), path.join(root, 'Folder')]);
  const progress = [];
  const result = await run(entries, { prefix: 'new-' }, (event) => progress.push(event.done));
  assert.deepEqual(result, { count: 2, total: 2, errors: [] });
  assert.deepEqual(progress, [1, 2]);
  assert.equal(await fs.readFile(path.join(root, 'new-Photo 01.JPG'), 'utf8'), 'first');
  assert.equal((await fs.stat(path.join(root, 'new-Folder'))).isDirectory(), true);
});

test('case-only renames work on the current filesystem', async (t) => {
  const root = await fixture(t);
  const [entry] = await loadEntries([path.join(root, 'Photo 01.JPG')]);
  const result = await run([entry], { caseMode: 'lower', extensionMode: 'lower' });
  assert.equal(result.count, 1, JSON.stringify(result.errors));
  assert.ok((await fs.readdir(root)).includes('photo 01.jpg'));
  assert.equal(await fs.readFile(path.join(root, 'photo 01.jpg'), 'utf8'), 'first');
});

test('does not rename an item replaced after it was selected', async (t) => {
  const root = await fixture(t);
  const source = path.join(root, 'Photo 01.JPG');
  const [entry] = await loadEntries([source]);
  await fs.rename(source, path.join(root, 'original'));
  await fs.writeFile(source, 'replacement');
  const result = await run([entry], { prefix: 'new-' });
  assert.equal(result.count, 0);
  assert.match(result.errors[0].message, /changed/);
  assert.equal(await fs.readFile(source, 'utf8'), 'replacement');
});

test('rejects selecting both a folder and its child', async (t) => {
  const root = await fixture(t);
  const folder = path.join(root, 'Folder');
  const child = path.join(folder, 'child');
  await fs.writeFile(child, 'child');
  await assert.rejects(loadEntries([folder, child]), /folder or items inside/);
});

test('does not replace a distinct hard link to the same file', async (t) => {
  const root = await fixture(t);
  const source = path.join(root, 'Photo 01.JPG');
  const target = path.join(root, 'photo 01.JPG');
  try {
    await fs.link(source, target);
  } catch (error) {
    if (error.code === 'EEXIST') return;
    throw error;
  }
  const [entry] = await loadEntries([source]);
  const [row] = await preview([entry], { nameMode: 'fixed', nameValue: 'photo 01' });
  assert.match(row.error, /already exists/);
});

test('word removal, cropping, case exceptions and character translation compose in order', () => {
  const entry = { name: 'draft holiday iphone_2024.jpg', path: '/photos/draft holiday iphone_2024.jpg', isDirectory: false };
  assert.equal(renameName(entry, {
    removeWords: 'draft', trim: true, cropText: '2024', cropMode: 'after',
    caseMode: 'title', caseExceptions: 'iPhone', translateFrom: '_', translateTo: '-',
  }, 0), 'Holiday iPhone-.jpg');
  assert.throws(() => renameName(entry, { translateFrom: 'aa', translateTo: 'xy' }, 0), /unique/);
  assert.throws(() => renameName(entry, { translateFrom: 'ab', translateTo: 'x' }, 0), /equal number/);
});

test('custom dates, ancestor levels and inserted base-16 numbers are reflected in preview names', () => {
  const entry = { name: 'Photo.jpg', path: '/library/trips/summer/Photo.jpg', isDirectory: false,
    createdMs: new Date(2024, 0, 5).getTime() };
  assert.equal(renameName(entry, {
    parentMode: 'prefix', parentLevels: 2, parentSeparator: '_',
    dateMode: 'suffix', dateSeparator: '_', dateFormat: 'custom', dateCustom: 'DD.MM.YYYY', dateOffset: -1,
    numberMode: 'insert', numberPosition: 0, numberStart: 10, numberStep: 1, numberBase: 16,
    numberCase: 'upper', numberPad: 2, numberSeparator: '-',
  }, 0), '0A-trips_summer_Photo_04.01.2024.jpg');
});

test('numbering can restart per parent folder and repeat after a fixed count', async (t) => {
  const root = await fixture(t);
  const folder = path.join(root, 'Folder');
  await fs.writeFile(path.join(folder, 'nested.txt'), 'a');
  const entries = await loadEntries([path.join(root, 'Photo 01.JPG'), path.join(root, 'Photo 02.JPG'), path.join(folder, 'nested.txt')]);
  const rows = await preview(entries, { numberMode: 'suffix', numberStart: 1, numberStep: 1,
    numberCycle: 1, numberPerFolder: true });
  assert.deepEqual(rows.map((item) => item.after), ['Photo 011.JPG', 'Photo 021.JPG', 'nested1.txt']);
});

test('recursive previews respect depth and rename children before parent folders', async (t) => {
  const root = await fixture(t);
  const folder = path.join(root, 'Folder');
  await fs.mkdir(path.join(folder, 'nested'));
  await fs.writeFile(path.join(folder, 'nested', 'file.txt'), 'content');
  await fs.writeFile(path.join(folder, '.hidden'), 'hidden');
  const entries = await loadEntries([folder]);
  const shallow = await expandEntries(entries, { filterSubfolders: true, filterDepth: 1, filterHidden: false });
  assert.deepEqual(shallow.map((entry) => entry.name), ['Folder', 'nested']);
  const snapshot = await expandEntries(entries, { filterSubfolders: true, filterHidden: false });
  await fs.writeFile(path.join(folder, 'later.txt'), 'later');
  const rules = { prefix: 'new-' };
  assert.equal((await run(snapshot, rules)).count, 3);
  assert.equal(await fs.readFile(path.join(root, 'new-Folder', 'new-nested', 'new-file.txt'), 'utf8'), 'content');
  assert.equal(await fs.readFile(path.join(root, 'new-Folder', 'later.txt'), 'utf8'), 'later');
  assert.equal(await fs.readFile(path.join(root, 'new-Folder', '.hidden'), 'utf8'), 'hidden');
});

test('recursive scanning rejects a selected folder replaced by a symbolic link', async (t) => {
  const root = await fixture(t);
  const folder = path.join(root, 'Folder');
  const [entry] = await loadEntries([folder]);
  await fs.rename(folder, path.join(root, 'original-folder'));
  await fs.symlink(root, folder);
  await assert.rejects(expandEntries([entry], { filterSubfolders: true }), /Folder changed since selection/);
});

test('metadata-only changes are previewed and applied without renaming', async (t) => {
  const root = await fixture(t);
  const target = path.join(root, 'Photo 01.JPG');
  const [entry] = await loadEntries([target]);
  const rules = { permissions: '640', timestampModified: '2024-01-05T12:30' };
  const [row] = await preview([entry], rules);
  assert.equal(row.needsUpdate, true);
  assert.equal(row.after, row.name);
  assert.equal((await run([entry], rules)).count, 1);
  const stats = await fs.stat(target);
  assert.equal(stats.mode & 0o777, 0o640);
  assert.equal(stats.mtimeMs, new Date('2024-01-05T12:30').getTime());
  await assert.rejects(preview([entry], { permissions: '888' }), /octal/);
});

test('metadata changes reject symbolic links before modifying their targets', async (t) => {
  const root = await fixture(t);
  const link = path.join(root, 'link');
  await fs.symlink(path.join(root, 'Photo 01.JPG'), link);
  const [entry] = await loadEntries([link]);
  const [row] = await preview([entry], { permissions: '600' });
  assert.match(row.error, /symbolic links/);
  await assert.rejects(run([entry], { permissions: '600' }), /conflicts/);
});

test('copy and move rename regular files to a chosen folder without replacing files', async (t) => {
  const root = await fixture(t);
  const destination = path.join(root, 'destination');
  await fs.mkdir(destination);
  const first = path.join(root, 'Photo 01.JPG');
  const second = path.join(root, 'Photo 02.JPG');
  const [copy] = await loadEntries([first]);
  const rules = { destinationMode: 'copy', destinationPath: destination, prefix: 'new-' };
  assert.equal((await preview([copy], rules))[0].needsUpdate, true);
  assert.equal((await run([copy], rules)).count, 1);
  assert.equal(await fs.readFile(first, 'utf8'), 'first');
  assert.equal(await fs.readFile(path.join(destination, 'new-Photo 01.JPG'), 'utf8'), 'first');
  const [conflict] = await preview([copy], rules);
  assert.match(conflict.error, /already exists/);
  const [move] = await loadEntries([second]);
  assert.equal((await run([move], { ...rules, destinationMode: 'move' })).count, 1);
  await assert.rejects(fs.access(second), { code: 'ENOENT' });
  assert.equal(await fs.readFile(path.join(destination, 'new-Photo 02.JPG'), 'utf8'), 'second');
});

test('copies and moves whole folders, preserving nested contents and symlinks', async (t) => {
  const root = await fixture(t);
  const source = path.join(root, 'Folder');
  const destination = path.join(root, 'destination');
  await fs.mkdir(destination);
  await fs.mkdir(path.join(source, 'nested'));
  await fs.writeFile(path.join(source, 'nested', 'file.txt'), 'content');
  await fs.symlink('nested/file.txt', path.join(source, 'link'));
  const [entry] = await loadEntries([source]);
  const rules = { destinationMode: 'copy', destinationPath: destination, prefix: 'new-' };
  const copy = await run([entry], rules);
  assert.equal(copy.count, 1, JSON.stringify(copy.errors));
  const copied = path.join(destination, 'new-Folder');
  assert.equal(await fs.readFile(path.join(copied, 'nested', 'file.txt'), 'utf8'), 'content');
  assert.equal(await fs.readlink(path.join(copied, 'link')), 'nested/file.txt');
  assert.equal(await fs.readFile(path.join(source, 'nested', 'file.txt'), 'utf8'), 'content');
  assert.match((await preview([entry], rules))[0].error, /already exists/);
  const move = await run([entry], { ...rules, destinationMode: 'move', prefix: 'moved-' });
  assert.equal(move.count, 1, JSON.stringify(move.errors));
  await assert.rejects(fs.lstat(source), { code: 'ENOENT' });
  assert.equal(await fs.readFile(path.join(destination, 'moved-Folder', 'nested', 'file.txt'), 'utf8'), 'content');
});

test('rejects transferring folders into themselves or with selected descendants', async (t) => {
  const root = await fixture(t);
  const source = path.join(root, 'Folder');
  const child = path.join(source, 'child');
  await fs.writeFile(child, 'child');
  const [folder] = await loadEntries([source]);
  const nested = await expandEntries([folder], { filterSubfolders: true });
  const rules = { destinationMode: 'copy', destinationPath: root, prefix: 'new-' };
  assert.match((await preview(nested, rules))[0].error, /descendants/);
  assert.match((await preview([folder], { ...rules, destinationPath: source }))[0].error, /inside/);
});

test('updates creation date and Finder hidden flag on macOS', { skip: process.platform !== 'darwin' }, async (t) => {
  const { execFileSync } = require('node:child_process');
  const root = await fixture(t);
  const target = path.join(root, 'Photo 01.JPG');
  const [entry] = await loadEntries([target]);
  const rules = { timestampCreated: '2020-01-05T12:30', finderHidden: 'hidden' };
  assert.equal((await preview([entry], rules))[0].needsUpdate, true);
  const result = await run([entry], rules);
  assert.equal(result.count, 1, JSON.stringify(result.errors));
  assert.equal((await fs.stat(target)).birthtimeMs, new Date(rules.timestampCreated).getTime());
  assert.match(execFileSync('/usr/bin/stat', ['-f', '%Sf', target], { encoding: 'utf8' }), /hidden/);
  const visible = await run([entry], { finderHidden: 'visible' });
  assert.equal(visible.count, 1, JSON.stringify(visible.errors));
  assert.doesNotMatch(execFileSync('/usr/bin/stat', ['-f', '%Sf', target], { encoding: 'utf8' }), /hidden/);
  try {
    const locked = await run([entry], { finderLocked: 'locked' });
    assert.equal(locked.count, 1, JSON.stringify(locked.errors));
    assert.match(execFileSync('/usr/bin/stat', ['-f', '%Sf', target], { encoding: 'utf8' }), /uchg/);
  } finally {
    const unlocked = await run([entry], { finderLocked: 'unlocked' });
    assert.equal(unlocked.count, 1, JSON.stringify(unlocked.errors));
  }
  assert.doesNotMatch(execFileSync('/usr/bin/stat', ['-f', '%Sf', target], { encoding: 'utf8' }), /uchg/);
});

test('JavaScript rules transform names in isolation and apply exactly the reviewed preview', async (t) => {
  const root = await fixture(t);
  const [entry] = await loadEntries([path.join(root, 'Photo 01.JPG')]);
  const rules = { prefix: 'pre-', javascript: `
    if (typeof process !== 'undefined' || typeof require !== 'undefined' || typeof fetch !== 'undefined') throw Error('Host access available');
    return index + '-' + name.toLowerCase() + '-' + Math.random();
  ` };
  const rows = await preview([entry], rules);
  assert.match(rows[0].after, /^0-pre-photo 01\.jpg-0\./);
  const result = await run([entry], rules, () => {}, rows);
  assert.equal(result.count, 1, JSON.stringify(result.errors));
  assert.equal(await fs.readFile(path.join(root, rows[0].after), 'utf8'), 'first');
});

test('JavaScript rules reject invalid results and interrupt infinite loops', async (t) => {
  const root = await fixture(t);
  const entries = await loadEntries([path.join(root, 'Photo 01.JPG')]);
  await assert.rejects(preview(entries, { javascript: 'return 123;' }), /return a filename string/);
  await assert.rejects(preview(entries, { javascript: 'while (true) {}' }), /interrupted/i);
});
