const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('bundled color schemes have a macOS default and valid light and dark accents', () => {
  const file = path.join(__dirname, '..', 'src', 'renderer', 'color-schemes.json');
  const { schemes } = JSON.parse(fs.readFileSync(file, 'utf8'));

  assert.equal(schemes[0].id, 'macos-default');
  assert.ok(schemes.length > 1);
  schemes.forEach((scheme) => {
    assert.ok(scheme.id && scheme.label && scheme.description);
    for (const appearance of ['light', 'dark']) {
      for (const key of ['primary', 'secondary']) {
        assert.match(scheme.colors[appearance][key], /^#[\da-f]{6}$/i);
      }
    }
  });
});
