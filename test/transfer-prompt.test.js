const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildTransferPrompt } = require('../src/main/transfer-prompt');

test('buildTransferPrompt customizes the alert for one item and its destination', () => {
  assert.deepEqual(buildTransferPrompt(['/Users/me/Photos/summer.jpg'], '/Users/me/Pictures', 'Pictures'), {
    message: 'What would you like to do with “summer.jpg”?',
    detail: 'Destination: Pictures\n\nCopy keeps the originals. Move removes them from their current folder.',
  });
});

test('buildTransferPrompt summarizes multiple dragged items and falls back to the destination name', () => {
  assert.deepEqual(buildTransferPrompt(['/Users/me/a.txt', '/Users/me/b.txt'], '/Users/me/Documents'), {
    message: 'What would you like to do with 2 selected items?',
    detail: 'Destination: Documents\n\nCopy keeps the originals. Move removes them from their current folder.',
  });
});
