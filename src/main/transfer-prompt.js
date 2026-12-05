const path = require('node:path');

function buildTransferPrompt(paths, destination, destinationLabel) {
  const names = paths.map((item) => path.basename(item));
  const message =
    names.length === 1
      ? `What would you like to do with “${names[0]}”?`
      : `What would you like to do with ${names.length} selected items?`;
  const label = typeof destinationLabel === 'string' && destinationLabel.trim()
    ? destinationLabel.trim()
    : path.basename(destination) || destination;

  return {
    message,
    detail: `Destination: ${label}\n\nCopy keeps the originals. Move removes them from their current folder.`,
  };
}

module.exports = { buildTransferPrompt };
