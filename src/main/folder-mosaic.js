const fs = require('node:fs/promises');
const path = require('node:path');

const MEDIA_FILE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|mp4|m4v|mov|webm)$/i;
const MAX_SAMPLES = 4;

// Counts the folder's files (not subfolders) and picks random pictures/videos from its top level.
// The renderer applies the 80% media rule, so that threshold stays in one place.
async function sampleFolderMedia(dirPath, { showHidden = false } = {}) {
  const dirents = await fs.readdir(dirPath, { withFileTypes: true });
  const files = dirents.filter((d) => !d.isDirectory() && (showHidden || !d.name.startsWith('.')));
  const media = files.filter((d) => MEDIA_FILE.test(d.name)).map((d) => path.join(dirPath, d.name));

  // Partial Fisher-Yates: only the first MAX_SAMPLES positions need to be random.
  const picks = [...media];
  const count = Math.min(MAX_SAMPLES, picks.length);
  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(Math.random() * (picks.length - i));
    [picks[i], picks[j]] = [picks[j], picks[i]];
  }

  return { files: files.length, media: media.length, samples: picks.slice(0, count) };
}

module.exports = { sampleFolderMedia };
