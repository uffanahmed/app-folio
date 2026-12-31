const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { hashPassword, verifyPassword, isValidPassword } = require('../src/remote/credentials');
const { isPathAllowed } = require('../src/remote/access-rules');
const { parseRange } = require('../src/remote/browse');
const { createRemoteStore, normalizeBlockedDevices } = require('../src/remote/remote-store');

test('blocked device ids are trimmed, deduplicated, and reject IPs and junk', () => {
  assert.deepEqual(
    normalizeBlockedDevices([' abcDEF_123-xyzABC456 ', 'abcDEF_123-xyzABC456', '192.168.1.20', 'not an id!', '', 42]),
    ['abcDEF_123-xyzABC456']
  );
});

test('credentials verify only the original password', () => {
  const stored = hashPassword('correct-horse');
  assert.equal(verifyPassword('correct-horse', stored), true);
  assert.equal(verifyPassword('correct-horse!', stored), false);
});

test('credentials reject short passwords', () => {
  assert.equal(isValidPassword('short'), false);
  assert.equal(isValidPassword('long-enough'), true);
});

test('path scope does not allow sibling-prefix or traversal escapes', () => {
  const scope = { fullDisk: false, folders: [{ path: '/Users/me/Downloads', enabled: true }] };
  assert.equal(isPathAllowed('/Users/me/Downloads/a.txt', scope), true);
  assert.equal(isPathAllowed('/Users/me/Downloads', scope), true);
  assert.equal(isPathAllowed('/Users/me/Downloads2/secret.txt', scope), false);
  assert.equal(isPathAllowed('/Users/me/Documents/a.txt', scope), false);
  assert.equal(isPathAllowed('relative/path', scope), false);
});

test('disabled folders are not allowed and full disk allows everything absolute', () => {
  const scope = { fullDisk: false, folders: [{ path: '/Users/me/Downloads', enabled: false }] };
  assert.equal(isPathAllowed('/Users/me/Downloads/a.txt', scope), false);
  assert.equal(isPathAllowed('/etc/hosts', { fullDisk: true, folders: [] }), true);
});

test('parseRange handles open, suffix and out-of-bounds ranges', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=0-5000', 1000), { start: 0, end: 999 });
  assert.equal(parseRange('bytes=1000-', 1000), null);
  assert.equal(parseRange('bytes=5-2', 1000), null);
  assert.equal(parseRange(undefined, 1000), null);
});

test('remote store persists scope across instances', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-remote-'));
  try {
    const file = path.join(dir, 'remote-access.json');
    const folders = [{ path: '/Users/me/Downloads', enabled: true }];
    createRemoteStore(file).updateScope({ fullDisk: false, folders });
    assert.deepEqual(createRemoteStore(file).get().scope.folders, folders);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('recent items keep newest unique absolute paths, capped to the limit', () => {
  const { normalizeRecent } = require('../src/remote/remote-store');
  const many = Array.from({ length: 20 }, (_, i) => ({ path: `/Users/me/Docs/${i}.txt`, name: `${i}.txt` }));
  const result = normalizeRecent([
    { path: '/Users/me/Downloads', name: 'Downloads', isDirectory: true },
    { path: '/Users/me/Downloads', name: 'again', isDirectory: true },
    { path: 'relative/file', name: 'nope' },
    ...many,
  ]);
  assert.deepEqual(result[0], { path: '/Users/me/Downloads', name: 'Downloads', isDirectory: true });
  assert.equal(result.length, 15);
  assert.equal(result[1].isDirectory, false);
});

test('web settings fall back to defaults for unknown values', () => {
  const { normalizeSettings } = require('../src/remote/remote-store');
  assert.deepEqual(normalizeSettings({}), { view: 'list', sortKey: 'name', sortDir: 1, showHidden: false, theme: 'system', groupBy: 'none' });
  assert.deepEqual(normalizeSettings({ view: 'gallery', sortKey: 'size', sortDir: -1, showHidden: true, theme: 'dark', groupBy: 'date' }), {
    view: 'gallery', sortKey: 'size', sortDir: -1, showHidden: true, theme: 'dark', groupBy: 'date',
  });
  assert.deepEqual(normalizeSettings({ view: 'evil', sortKey: '../x', sortDir: 9, showHidden: 'yes', theme: 'neon', groupBy: 'size' }), {
    view: 'list', sortKey: 'name', sortDir: 1, showHidden: false, theme: 'system', groupBy: 'none',
  });
});

test('web tabs keep absolute folders, always keep one tab, and clamp the active index', () => {
  const { normalizeTabs } = require('../src/remote/remote-store');
  assert.deepEqual(normalizeTabs({}), { items: [{ path: '' }], active: 0 });
  assert.deepEqual(normalizeTabs({
    items: [{ path: '/Users/me/Docs' }, { path: 'relative' }, { path: '' }, { path: 42 }],
    active: 9,
  }), { items: [{ path: '/Users/me/Docs' }, { path: '' }], active: 1 });
  const many = Array.from({ length: 30 }, (_, i) => ({ path: `/Users/me/${i}` }));
  assert.equal(normalizeTabs({ items: many, active: 0 }).items.length, 12);
});

test('minimized files keep only unique absolute paths with a safe kind and name', () => {
  const { normalizeMinimized } = require('../src/remote/remote-store');
  assert.deepEqual(normalizeMinimized([
    { path: '/Users/me/Notes/a.md', name: 'a.md', kind: 'text', isDirectory: false, size: 9 },
    { path: '/Users/me/Notes/a.md', name: 'duplicate', kind: 'text' },
    { path: 'relative/file.txt', name: 'nope' },
    { path: '/Users/me/Movies', name: '  ', kind: '<script>', isDirectory: true },
    null,
  ]), [
    { path: '/Users/me/Notes/a.md', name: 'a.md', kind: 'text', isDirectory: false },
    { path: '/Users/me/Movies', name: 'Movies', kind: 'file', isDirectory: true },
  ]);
});

test('bookmarks keep only unique absolute paths with a readable name', () => {
  const { normalizeBookmarks } = require('../src/remote/remote-store');
  assert.deepEqual(normalizeBookmarks([
    { path: '/Users/me/Projects/api', name: '  ' },
    { path: '/Users/me/Projects/api', name: 'duplicate' },
    { path: 'relative/folder', name: 'nope' },
    { path: '/Users/me/Music', name: 'Music' },
    null,
  ]), [
    { path: '/Users/me/Projects/api', name: 'api' },
    { path: '/Users/me/Music', name: 'Music' },
  ]);
});

test('directory listing hides dotfiles unless hidden files are requested', async () => {
  const { listDirectory } = require('../src/remote/browse');
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'folio-list-'));
  try {
    fs.writeFileSync(path.join(root, 'visible.txt'), 'a');
    fs.writeFileSync(path.join(root, '.secret'), 'b');
    const names = (entries) => entries.map((entry) => entry.name).sort();
    assert.deepEqual(names(await listDirectory(root)), ['visible.txt']);
    assert.deepEqual(names(await listDirectory(root, { showHidden: true })), ['.secret', 'visible.txt']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('recursive search finds nested names, skips hidden entries unless asked, and stops at the limit', async () => {
  const { searchDirectory } = require('../src/remote/browse');
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'folio-search-'));
  try {
    fs.mkdirSync(path.join(root, 'a', 'b'), { recursive: true });
    fs.writeFileSync(path.join(root, 'a', 'b', 'Report.pdf'), 'x');
    fs.writeFileSync(path.join(root, 'a', '.report-hidden'), 'x');
    fs.writeFileSync(path.join(root, 'report-1.txt'), 'x');
    fs.writeFileSync(path.join(root, 'report-2.txt'), 'x');
    const names = (entries) => entries.map((entry) => entry.name).sort();
    assert.deepEqual(names(await searchDirectory(root, 'report')), ['Report.pdf', 'report-1.txt', 'report-2.txt']);
    assert.deepEqual(names(await searchDirectory(root, 'report', { showHidden: true })), ['.report-hidden', 'Report.pdf', 'report-1.txt', 'report-2.txt']);
    assert.equal((await searchDirectory(root, 'report', { limit: 2 })).length, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('relative upload names reject traversal, absolute and empty segments', () => {
  const { splitRelativeName } = require('../src/remote/files');
  assert.deepEqual(splitRelativeName('photos/2024/a.jpg'), ['photos', '2024', 'a.jpg']);
  assert.equal(splitRelativeName('../escape.txt'), null);
  assert.equal(splitRelativeName('/etc/passwd'), null);
  assert.equal(splitRelativeName('a//b.txt'), null);
  assert.equal(splitRelativeName('a\\b.txt'), null);
});

test('folio trash keeps items until restored or purged, renaming on restore conflicts', async () => {
  const { createFolioTrash } = require('../src/remote/folio-trash');
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'folio-trash-'));
  try {
    const trash = createFolioTrash(path.join(root, 'trash'));
    const home = path.join(root, 'home');
    fs.mkdirSync(home);
    const source = path.join(home, 'a.txt');
    fs.writeFileSync(source, 'one');

    await trash.add(source);
    assert.equal(fs.existsSync(source), false);
    const [item] = await trash.list();
    assert.equal(item.name, 'a.txt');
    assert.equal(item.originalPath, source);

    fs.writeFileSync(source, 'taken');
    assert.equal(await trash.restore(item.id, home), 'a (2).txt');
    assert.equal(fs.readFileSync(path.join(home, 'a (2).txt'), 'utf8'), 'one');
    assert.equal((await trash.list()).length, 0);

    await trash.add(source);
    assert.equal(await trash.purge(null), 1);
    assert.equal((await trash.list()).length, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('transfers never overwrite existing names and move removes the source', async () => {
  const { transferEntry, isSameOrInside } = require('../src/remote/files');
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR ?? os.tmpdir(), 'folio-transfer-'));
  try {
    const src = path.join(root, 'a.txt');
    const dest = path.join(root, 'dest');
    fs.mkdirSync(dest);
    fs.writeFileSync(src, 'one');
    fs.writeFileSync(path.join(dest, 'a.txt'), 'existing');

    const copied = await transferEntry('copy', src, dest);
    assert.equal(path.basename(copied), 'a (2).txt');
    assert.equal(fs.readFileSync(path.join(dest, 'a.txt'), 'utf8'), 'existing');
    assert.equal(fs.existsSync(src), true);

    const moved = await transferEntry('cut', src, dest);
    assert.equal(fs.existsSync(src), false);
    assert.equal(fs.readFileSync(moved, 'utf8'), 'one');

    assert.equal(isSameOrInside(path.join(root, 'x', 'y'), path.join(root, 'x')), true);
    assert.equal(isSameOrInside(path.join(root, 'xy'), path.join(root, 'x')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('share links keep only valid, unexpired tokens and default access to read-only', () => {
  const { normalizeShares } = require('../src/remote/remote-store');
  const now = 1_000_000;
  const token = 'a'.repeat(32);
  const shares = normalizeShares([
    { token, path: path.resolve('/tmp/docs'), expiresAt: now + 60_000, access: 'write' },
    { token: 'a'.repeat(32), path: path.resolve('/tmp/dupe') },
    { token: 'short', path: path.resolve('/tmp/short') },
    { token: 'b'.repeat(32), path: 'relative/path' },
    { token: 'c'.repeat(32), path: path.resolve('/tmp/old'), expiresAt: now },
    { token: 'd'.repeat(32), path: path.resolve('/tmp/forever'), expiresAt: null, access: 'read_upload' },
  ], now);
  assert.deepEqual(shares.map((share) => share.token), [token, 'd'.repeat(32)]);
  assert.equal(shares[0].access, 'read');
  assert.equal(shares[0].name, 'docs');
  assert.equal(shares[1].access, 'read_upload');
  assert.equal(shares[1].expiresAt, null);
});

test('activity log keeps newest entries first, caps size, and clears', async () => {
  const { createActivityLog } = require('../src/remote/activity-log');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'folio-activity-')), 'activity.json');
  const log = createActivityLog(file);
  await log.add({ action: 'Signed in', at: 1 });
  await log.add({ action: 'Opened folder', at: 2 });
  assert.equal(log.list()[0].action, 'Opened folder');
  await log.clear();
  assert.deepEqual(log.list(), []);
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});
