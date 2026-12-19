const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { hashPassword, verifyPassword, isValidUsername, isValidPassword } = require('../src/remote/credentials');
const { isPathAllowed } = require('../src/remote/access-rules');
const { parseRange } = require('../src/remote/browse');
const { createRemoteStore } = require('../src/remote/remote-store');

test('credentials verify only the original password', () => {
  const stored = hashPassword('correct-horse');
  assert.equal(verifyPassword('correct-horse', stored), true);
  assert.equal(verifyPassword('correct-horse!', stored), false);
});

test('credentials reject short passwords and malformed usernames', () => {
  assert.equal(isValidPassword('short'), false);
  assert.equal(isValidUsername('ab'), false);
  assert.equal(isValidUsername('bad name'), false);
  assert.equal(isValidUsername('uffan_1'), true);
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
