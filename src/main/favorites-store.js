const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const clone = (value) => JSON.parse(JSON.stringify(value));

const normalizeNode = (node) => {
  if (!node || typeof node !== 'object' || typeof node.id !== 'string' || !node.id || typeof node.name !== 'string') {
    return null;
  }

  const name = node.name.trim();
  if (!name) return null;

  if (node.type === 'group') {
    return {
      id: node.id,
      type: 'group',
      name,
      children: Array.isArray(node.children) ? node.children.map(normalizeNode).filter(Boolean) : [],
    };
  }

  if (node.type === 'favorite' && typeof node.path === 'string' && node.path) {
    return {
      id: node.id,
      type: 'favorite',
      name,
      path: node.path,
      isDirectory: Boolean(node.isDirectory),
      ...(node.builtin ? { builtin: true } : {}),
    };
  }

  return null;
};

const findGroup = (nodes, id) => {
  if (id === null) return nodes;
  for (const node of nodes) {
    if (node.type !== 'group') continue;
    if (node.id === id) return node.children;
    const result = findGroup(node.children, id);
    if (result) return result;
  }
  return null;
};

const findNode = (nodes, id) => {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.type === 'group') {
      const result = findNode(node.children, id);
      if (result) return result;
    }
  }
  return null;
};

const removeNode = (nodes, id) => {
  const index = nodes.findIndex((node) => node.id === id);
  if (index >= 0) {
    nodes.splice(index, 1);
    return true;
  }
  return nodes.some((node) => node.type === 'group' && removeNode(node.children, id));
};

const validateName = (value) => {
  const name = String(value ?? '').trim();
  if (!name) throw new Error('Enter a group name');
  return name;
};

// Bump when default locations are added. Each default carries `addedIn`, so existing
// users receive only the defaults newer than their stored version.
const DEFAULT_SEED_VERSION = 2;

function createFavoritesStore(filePath) {
  let groups = [];
  let seedVersion = 0;

  const save = () => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify({ seedVersion, groups }, null, 2));
    fs.renameSync(tempPath, filePath);
  };

  const load = () => {
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      // Files written before seedVersion existed used `seeded: true` for version 1.
      if (Number.isInteger(raw.seedVersion)) seedVersion = raw.seedVersion;
      else seedVersion = raw.seeded === true ? 1 : 0;
      groups = Array.isArray(raw.groups) ? raw.groups.map(normalizeNode).filter(Boolean) : [];
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not read favorites from ${filePath}:`, error.message);
      groups = [];
      seedVersion = 0;
    }
    return clone(groups);
  };

  // Imports default locations newer than the stored seed version. Paths already present
  // are skipped, and defaults the user deleted are not re-added for older versions.
  const seedDefaults = (items) => {
    if (seedVersion >= DEFAULT_SEED_VERSION) return;
    const known = new Set(groups.filter((node) => node.type === 'favorite').map((node) => node.path));
    const defaults = items
      .filter((item) => (item.addedIn ?? 1) > seedVersion && !known.has(item.path) && known.add(item.path))
      .map((item) => ({
        id: randomUUID(),
        type: 'favorite',
        name: item.name,
        path: item.path,
        isDirectory: true,
        builtin: true,
      }));
    groups = [...defaults, ...groups];
    seedVersion = DEFAULT_SEED_VERSION;
    save();
  };

  const createGroup = (parentId, value) => {
    const target = findGroup(groups, parentId);
    if (!target) throw new Error('The parent group no longer exists');
    const group = { id: randomUUID(), type: 'group', name: validateName(value), children: [] };
    target.push(group);
    save();
    return clone(group);
  };

  const addItems = (groupId, items) => {
    const target = findGroup(groups, groupId);
    if (!target) throw new Error('The destination group no longer exists');
    if (!Array.isArray(items)) throw new TypeError('Favorite items must be an array');

    let added = 0;
    let duplicates = 0;
    for (const item of items) {
      if (
        !item
        || typeof item.path !== 'string'
        || !item.path
        || typeof item.name !== 'string'
        || typeof item.isDirectory !== 'boolean'
      ) {
        throw new TypeError('Favorite items require a path, name, and directory flag');
      }

      if (target.some((node) => node.type === 'favorite' && node.path === item.path)) {
        duplicates += 1;
        continue;
      }
      target.push({
        id: randomUUID(),
        type: 'favorite',
        name: item.name,
        path: item.path,
        isDirectory: item.isDirectory,
      });
      added += 1;
    }

    if (added) save();
    return { added, duplicates };
  };

  const renameGroup = (id, value) => {
    const group = findNode(groups, id);
    if (!group || group.type !== 'group') throw new Error('The group no longer exists');
    group.name = validateName(value);
    save();
    return clone(group);
  };

  // Moves a node under parentId (null = root), before beforeId or at the end when beforeId is null.
  const moveNode = (id, parentId, beforeId = null) => {
    const node = findNode(groups, id);
    if (!node) throw new Error('The favorite no longer exists');
    if (node.type === 'group' && (parentId === id || findNode(node.children, parentId))) {
      throw new Error('A group cannot be moved into itself');
    }
    const target = findGroup(groups, parentId);
    if (!target) throw new Error('The destination group no longer exists');
    if (beforeId !== null && beforeId !== id && !target.some((item) => item.id === beforeId)) {
      throw new Error('The drop position no longer exists');
    }
    if (beforeId === id) return;

    removeNode(groups, id);
    const index = beforeId === null ? target.length : target.findIndex((item) => item.id === beforeId);
    target.splice(index, 0, node);
    save();
  };

  const deleteNode = (id) => {
    if (!removeNode(groups, id)) throw new Error('The favorite no longer exists');
    save();
  };

  return {
    load,
    seedDefaults,
    getGroups: () => clone(groups),
    createGroup,
    addItems,
    renameGroup,
    moveNode,
    deleteNode,
  };
}

module.exports = { createFavoritesStore };
