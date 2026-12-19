const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseSpotlightDate, listTagged } = require('../src/main/places-service');

test('listTagged rejects tag names outside Finder’s standard set', async () => {
  await assert.rejects(listTagged('Red" || kMDItemFSName == "*'), /Unknown tag/);
});

test('parseSpotlightDate reads mdfind dates with their UTC offset', () => {
  assert.equal(parseSpotlightDate('2024-05-01 10:00:00 +0000'), Date.UTC(2024, 4, 1, 10));
  assert.equal(parseSpotlightDate(' 2024-05-01 12:30:00 +0200\n'), Date.UTC(2024, 4, 1, 10, 30));
  assert.ok(Number.isNaN(parseSpotlightDate('(null)')));
});
