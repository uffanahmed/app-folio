const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { sampleFolderMedia } = require('../src/main/folder-mosaic');

test('sampleFolderMedia counts visible files and samples at most four media files', async () => {
  const dir = await fs.mkdtemp(path.join(process.env.TMPDIR || os.tmpdir(), 'folio-mosaic-'));
  try {
    for (const name of ['a.jpg', 'b.png', 'c.mp4', 'd.mov', 'e.webm', 'notes.txt', '.hidden.jpg']) {
      await fs.writeFile(path.join(dir, name), '');
    }
    await fs.mkdir(path.join(dir, 'sub.jpg'));

    const result = await sampleFolderMedia(dir);
    assert.equal(result.files, 6);
    assert.equal(result.media, 5);
    assert.equal(result.samples.length, 4);
    result.samples.forEach((p) => assert.ok(result.media > 0 && p.startsWith(dir)));

    const withHidden = await sampleFolderMedia(dir, { showHidden: true });
    assert.equal(withHidden.files, 7);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
