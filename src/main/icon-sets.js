const fs = require('node:fs/promises');
const path = require('node:path');

const MANIFEST = 'icon-sets.json';
const IMAGE_FILE = /\.(png|ico|svg|jpe?g|gif|webp|avif)$/i;

const USER_MANIFEST_TEMPLATE = `[
  {
    "label": "My Icons",
    "directory": "my-icons",
    "icons": {
      "folder": "folder.png",
      "file": "file.png",
      "png": "image.png",
      "js": "javascript.ico"
    }
  }
]
`;

// "JS", ".js" and "Folder:Downloads" all normalise to lowercase keys without a leading dot.
const normalizeKey = (key) => String(key).trim().toLowerCase().replace(/^\./, '');

const slug = (label) =>
  String(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'set';

const isFile = async (filePath) => {
  try {
    return (await fs.stat(filePath)).isFile();
  } catch {
    return false;
  }
};

// `icons` may be an object or an array of objects (merged in order).
const flattenIcons = (icons) => {
  if (Array.isArray(icons)) return Object.assign({}, ...icons.filter((item) => item && typeof item === 'object'));
  return icons && typeof icons === 'object' ? icons : {};
};

async function resolveSet(item, manifestDir, source) {
  const baseDir = item.directory ? path.resolve(manifestDir, item.directory) : manifestDir;
  const icons = {};
  const missing = [];

  for (const [key, file] of Object.entries(flattenIcons(item.icons))) {
    if (typeof file !== 'string' || !file) continue;
    const absolute = path.resolve(baseDir, file);
    if (IMAGE_FILE.test(absolute) && (await isFile(absolute))) icons[normalizeKey(key)] = absolute;
    else missing.push(file);
  }

  return {
    id: `${source}:${slug(item.label)}`,
    label: item.label,
    isDefault: item.isDefault === true,
    source,
    icons,
    missing,
  };
}

async function readManifest(dir, source) {
  const manifestPath = path.join(dir, MANIFEST);
  let raw;
  try {
    raw = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { sets: [], errors: [] };
    return { sets: [], errors: [`${manifestPath}: ${err.message}`] };
  }

  const items = Array.isArray(raw) ? raw : [raw];
  const valid = items.filter((item) => item && typeof item === 'object' && typeof item.label === 'string');
  const errors = valid.length < items.length ? [`${manifestPath}: every icon set needs a "label"`] : [];
  const sets = await Promise.all(valid.map((item) => resolveSet(item, dir, source)));
  return { sets, errors };
}

// Bundled sets come first. Exactly one set ends up marked isDefault.
async function loadIconSets({ bundledDir, userDir }) {
  const bundled = await readManifest(bundledDir, 'bundled');
  const user = userDir ? await readManifest(userDir, 'user') : { sets: [], errors: [] };
  const sets = [...bundled.sets, ...user.sets];

  const seen = new Map();
  for (const set of sets) {
    const count = (seen.get(set.id) ?? 0) + 1;
    seen.set(set.id, count);
    if (count > 1) set.id = `${set.id}-${count}`;
  }

  const defaultSet = sets.find((s) => s.isDefault && s.source === 'bundled') ?? sets.find((s) => s.isDefault) ?? sets[0];
  sets.forEach((s) => {
    s.isDefault = s === defaultSet;
  });

  return { sets, errors: [...bundled.errors, ...user.errors] };
}

// Gives users an empty manifest plus an example to copy the first time they open the folder.
async function ensureUserIconDir(userDir) {
  await fs.mkdir(userDir, { recursive: true });
  const manifestPath = path.join(userDir, MANIFEST);
  if (!(await isFile(manifestPath))) await fs.writeFile(manifestPath, '[]\n');
  const examplePath = path.join(userDir, 'icon-sets.example.json');
  if (!(await isFile(examplePath))) await fs.writeFile(examplePath, USER_MANIFEST_TEMPLATE);
  return userDir;
}

module.exports = { loadIconSets, ensureUserIconDir, normalizeKey };
