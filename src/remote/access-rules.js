const path = require('node:path');

// Scope is either full disk access or a list of folders that can be toggled on and off.
// { fullDisk: boolean, folders: [{ path: string, enabled: boolean }] }
const enabledRoots = (scope) => {
  if (scope.fullDisk) return [path.sep];
  return scope.folders.filter((folder) => folder.enabled).map((folder) => folder.path);
};

// Expects an already-resolved (realpath) target so symlinks can't escape the allowed roots.
function isPathAllowed(realTarget, scope) {
  if (!path.isAbsolute(realTarget)) return false;
  if (scope.fullDisk) return true;
  return enabledRoots(scope).some((root) => realTarget === root || realTarget.startsWith(root + path.sep));
}

// Top-level shared folders can be shared but never moved or trashed from the browser.
const isShareRoot = (realTarget, scope) => enabledRoots(scope).includes(realTarget);

module.exports = { enabledRoots, isPathAllowed, isShareRoot };
