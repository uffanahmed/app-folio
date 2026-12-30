const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { renameName, loadEntries, preview, run } = require('../src/main/bulk-rename');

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
