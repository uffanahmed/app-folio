const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runSearch, buildNameMatcher } = require('../src/main/search-service');

const makeTree = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-search-'));
  const files = [
    'Report.pdf',
    'photo.JPG',
    'notes.txt',
    '.secret-report.txt',
    'work/report-2024.xlsx',
    'work/deep/nested/report-final.pdf',
    '.hidden-dir/report.md',
    'node_modules/pkg/report.js',
  ];
  files.forEach((file) => {
    fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), 'x');
  });
  fs.mkdirSync(path.join(root, 'reports'));
  return root;
};

const search = async (root, options) => {
  const found = [];
  const summary = await runSearch(root, options, { onBatch: (results) => found.push(...results) });
  return { names: found.map((entry) => path.relative(root, entry.path)).sort(), summary };
};

test('name matcher supports each match rule and case sensitivity', () => {
  const match = (query, mode, caseSensitive = false) => buildNameMatcher({ query, mode, caseSensitive });
  assert.equal(match('port', 'contains')('Report.pdf'), true);
  assert.equal(match('report.pdf', 'exact')('Report.pdf'), true);
  assert.equal(match('report.pdf', 'exact', true)('Report.pdf'), false);
  assert.equal(match('rep', 'startsWith')('Report.pdf'), true);
  assert.equal(match('.pdf', 'endsWith')('Report.pdf'), true);
  assert.equal(match('pdf', 'notContains')('Report.pdf'), false);
  assert.equal(match('r*t.p?f', 'wildcard')('Report.pdf'), true);
  assert.equal(match('^rep.*\\d', 'regex')('report-2024.xlsx'), true);
  assert.throws(() => match('(', 'regex'));
});

test('shallow search covers one level of subfolders and skips hidden items', async () => {
  const root = makeTree();
  const { names } = await search(root, { query: 'report' });
  assert.deepEqual(names, ['Report.pdf', 'reports', path.join('work', 'report-2024.xlsx')]);
});

test('deep search walks every level, with hidden items on request', async () => {
  const root = makeTree();
  const { names } = await search(root, { query: 'report', deep: true, hiddenFiles: true, hiddenFolders: true });
  assert.deepEqual(names, [
    '.hidden-dir',
    path.join('.hidden-dir', 'report.md'),
    '.secret-report.txt',
    'Report.pdf',
    'reports',
    path.join('work', 'deep', 'nested', 'report-final.pdf'),
    path.join('work', 'report-2024.xlsx'),
  ].filter((name) => name.toLowerCase().includes('report')));
});

test('extension filter limits results to matching files', async () => {
  const root = makeTree();
  const { names } = await search(root, { query: '', deep: true, extensions: ['pdf', 'jpg'] });
  assert.deepEqual(names, ['Report.pdf', 'photo.JPG', path.join('work', 'deep', 'nested', 'report-final.pdf')]);
});

test('a saved search restores its root and filters and finds files added since saving', async (t) => {
  const { readSmartFolders, writeSmartFolders } = await import('../src/renderer/js/utils/smart-folders.js');
  const root = makeTree();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const storage = {
    getItem: () => storage.value ?? null,
    setItem: (_key, value) => { storage.value = value; },
  };
  const folder = {
    id: 'pdf-reports',
    name: 'PDF reports',
    root,
    options: {
      query: 'report',
      mode: 'startsWith',
      files: true,
      folders: false,
      deep: true,
      caseSensitive: true,
      hiddenFiles: false,
      hiddenFolders: false,
      extensions: ['pdf'],
    },
  };
  writeSmartFolders([folder], storage);
  fs.writeFileSync(path.join(root, 'work', 'deep', 'report-new.pdf'), 'new');
  const [restored] = readSmartFolders(storage);
  assert.deepEqual(restored, folder);
  const { names } = await search(restored.root, restored.options);
  assert.deepEqual(names, ['work/deep/nested/report-final.pdf', 'work/deep/report-new.pdf']);

  writeSmartFolders([], storage);
  assert.deepEqual(readSmartFolders(storage), []);
  assert.ok(fs.existsSync(path.join(root, 'work', 'deep', 'report-new.pdf')));
});

test('an invalid saved search cannot replace an existing saved-search list', async () => {
  const { writeSmartFolders } = await import('../src/renderer/js/utils/smart-folders.js');
  const storage = { setItem: () => assert.fail('invalid search must not be written') };
  assert.throws(() => writeSmartFolders([{ id: 'bad', name: 'Broken', root: 'relative' }], storage), /valid search filters/);
});

test('a cancelled search stops and reports it', async () => {
  const root = makeTree();
  const signal = { cancelled: true };
  const summary = await runSearch(root, { query: 'report', deep: true }, { onBatch: () => {}, signal });
  assert.equal(summary.cancelled, true);
  assert.equal(summary.scannedFolders, 0);
});
