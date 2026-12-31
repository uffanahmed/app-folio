const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pipeline } = require('node:stream/promises');
const { isPathAllowed, enabledRoots, isShareRoot } = require('./access-rules');
const { listDirectory, searchDirectory, parseRange, mimeOf, kindOf } = require('./browse');
const { splitRelativeName, openAvailableFile, transferEntry, moveEntry, describeEntry, isSameOrInside } = require('./files');
const { MAX_SHARES, MAX_SHARE_DAYS } = require('./remote-store');

const UNDO_LIMIT = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const SESSION_COOKIE = 'folio_session';
// Long-lived random id per browser. Blocks are keyed on it, not on the IP address.
const DEVICE_COOKIE = 'folio_device';
const DEVICE_TTL_S = 365 * 24 * 60 * 60;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_TRACKED_LOGIN_IPS = 500;
const MAX_BODY_BYTES = 4096;
const MAX_ACTION_BYTES = 256 * 1024;
const MAX_TEXT_EDIT_BYTES = 1024 * 1024;
const MAX_ACTION_ITEMS = 500;
const ZIP_BIN = '/usr/bin/zip';
const UNZIP_BIN = '/usr/bin/unzip';
const ARCHIVE_TIMEOUT_MS = 10 * 60 * 1000;
const execFileAsync = promisify(execFile);
const ASSET_TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; media-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Short label such as "Safari on iPhone" for the connected devices list.
function describeClient(userAgent = '') {
  const system = /iPhone/.test(userAgent) ? 'iPhone'
    : /iPad/.test(userAgent) ? 'iPad'
      : /Android/.test(userAgent) ? 'Android'
        : /Windows/.test(userAgent) ? 'Windows'
          : /Macintosh|Mac OS X/.test(userAgent) ? 'Mac'
            : /Linux/.test(userAgent) ? 'Linux'
              : 'Unknown device';
  // Edge and Chrome both contain "Safari", so the more specific names are checked first.
  const browser = /Edg\//.test(userAgent) ? 'Edge'
    : /Firefox\//.test(userAgent) ? 'Firefox'
      : /Chrome\//.test(userAgent) ? 'Chrome'
        : /Safari\//.test(userAgent) ? 'Safari'
          : 'Browser';
  return `${browser} on ${system}`;
}

// Node reports IPv4 clients on a dual-stack socket as "::ffff:192.168.1.5"; strip the prefix so it matches the blocklist.
const normalizeIp = (address) => (address ?? 'unknown').replace(/^::ffff:/, '');

// deps:
//   webDir          folder with the browser UI (index.html, app.js, app.css)
//   thumbnails      { thumbnailFor(filePath) } from thumbnails.js
//   getScope        () => { fullDisk, folders }
//   verifyLogin     async (password) => boolean
//   getTls          async () => { cert, key }
//   getAddresses    () => string[] of LAN IPv4 addresses
//   trash           { list, find, add, restore, purge } from folio-trash.js
//   getShares       () => share link records (see normalizeShares)
//   setShares       (list) => normalized list
//   getBlockedDevices () => string[] of blocked device ids (see deviceFromRequest)
//   setBlockedDevices (list) => normalized list
//   onDevicesChanged () => void, called when sessions or blocks change
function createRemoteServer(deps) {
  const sessions = new Map(); // token -> { expiresAt, ip, userAgent, lastSeen }
  const failures = new Map(); // ip -> { count, lockedUntil }
  const undoStack = []; // in memory only: { type: 'move', from, to } or { type: 'copy', to }
  let server = null;
  let info = null;

  const recordUndo = (action) => {
    undoStack.push(action);
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  };
  const exists = (target) => fsp.lstat(target).then(() => true, () => false);

  const sessionFromRequest = (req) => {
    const match = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([A-Za-z0-9_-]+)`).exec(req.headers.cookie ?? '');
    if (!match) return null;
    const session = sessions.get(match[1]);
    if (!session || session.expiresAt < Date.now()) {
      sessions.delete(match[1]);
      return null;
    }
    session.lastSeen = Date.now();
    return match[1];
  };

  const deviceFromRequest = (req) => {
    const match = new RegExp(`(?:^|;\\s*)${DEVICE_COOKIE}=([A-Za-z0-9_-]{16,64})`).exec(req.headers.cookie ?? '');
    return match ? match[1] : null;
  };

  // Groups history entries by sign-in. A hash is stored instead of the token, so the log can't be used to sign in.
  const sessionKey = (token) => crypto.createHash('sha256').update(token).digest('hex').slice(0, 12);

  // `who` is a session (with key) or, for failed sign-ins, just the client's ip and device.
  const recordActivity = (who, action, detail = '') => {
    if (!deps.recordActivity) return;
    deps.recordActivity({
      action,
      detail,
      at: Date.now(),
      sessionKey: who?.key ?? null,
      ip: who?.ip ?? null,
      device: who?.device ?? null,
    });
  };

  const joinList = (value) => (Array.isArray(value) ? value : [value]).filter(Boolean).join(', ');

  // Maps authenticated API requests to readable history entries. Browsing noise (thumbnails, info, polling) returns null.
  const ACTIVITY_BY_ROUTE = {
    'GET /api/list': (body, q) => ({ action: 'Opened folder', detail: q.get('path') }),
    'GET /api/search': (body, q) => ({ action: 'Searched', detail: `"${q.get('q') ?? ''}" in ${q.get('path') ?? ''}` }),
    'GET /api/file': (body, q) => ({ action: q.get('download') === '1' ? 'Downloaded file' : 'Opened file', detail: q.get('path') }),
    'GET /api/zip': (body, q) => ({ action: 'Downloaded folder as ZIP', detail: q.get('path') }),
    'POST /api/upload': (body, q) => ({ action: 'Uploaded file', detail: `${q.get('name') ?? ''} to ${q.get('dir') ?? ''}` }),
    'POST /api/transfer': (body) => ({ action: body.op === 'cut' ? 'Moved' : 'Copied', detail: `${joinList(body.sources)} to ${body.dest ?? ''}` }),
    'POST /api/trash': (body) => ({ action: 'Moved to Trash', detail: joinList(body.paths) }),
    'POST /api/mkdir': (body) => ({ action: 'Created folder', detail: `${body.dir ?? ''}/${body.name ?? ''}` }),
    'POST /api/create-file': (body) => ({ action: 'Created file', detail: `${body.dir ?? ''}/${body.name ?? ''}` }),
    'POST /api/write': (body) => ({ action: 'Edited file', detail: body.path }),
    'POST /api/rename': (body) => ({ action: 'Renamed', detail: `${body.path ?? ''} to ${body.name ?? ''}` }),
    'POST /api/duplicate': (body) => ({ action: 'Duplicated', detail: joinList(body.paths ?? body.path) }),
    'POST /api/archive': (body) => ({ action: 'Archived', detail: joinList(body.paths ?? body.path) }),
    'POST /api/extract': (body) => ({ action: 'Extracted archive', detail: joinList(body.paths ?? body.path) }),
    'POST /api/undo': () => ({ action: 'Undid last action', detail: '' }),
    'POST /api/trash/restore': () => ({ action: 'Restored from Trash', detail: '' }),
    'POST /api/trash/delete': () => ({ action: 'Deleted permanently', detail: '' }),
    'POST /api/shares': (body) => ({ action: 'Created share link', detail: body.path ?? '' }),
    'POST /api/shares/revoke': () => ({ action: 'Revoked share link', detail: '' }),
    'POST /api/bookmarks': () => ({ action: 'Updated bookmarks', detail: '' }),
    'POST /api/minimized': () => ({ action: 'Updated minimized files', detail: '' }),
    'POST /api/settings': () => ({ action: 'Changed settings', detail: '' }),
  };

  const describeActivity = (req, url) => {
    const describe = ACTIVITY_BY_ROUTE[`${req.method} ${url.pathname}`];
    return describe ? describe(req.parsedBody ?? {}, url.searchParams) : null;
  };

  const isBlocked = (req) => {
    const device = deviceFromRequest(req);
    return Boolean(device) && deps.getBlockedDevices().includes(device);
  };

  const readJson = (req, limit = MAX_BODY_BYTES) =>
    new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > limit) {
          reject(new HttpError(413, 'Request too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          // Kept so the activity log can describe the action after the handler has run.
          req.parsedBody = parsed;
          resolve(parsed);
        } catch {
          reject(new HttpError(400, 'Invalid JSON'));
        }
      });
      req.on('error', reject);
    });

  const sendJson = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...headers });
    res.end(JSON.stringify(body));
  };

  // Returns the realpath of a requested path only when it sits inside an enabled root.
  async function authorizedPath(rawPath) {
    if (typeof rawPath !== 'string' || !path.isAbsolute(rawPath)) throw new HttpError(400, 'Path must be absolute');
    let real;
    try {
      real = await fsp.realpath(rawPath);
    } catch {
      throw new HttpError(404, 'Not found');
    }
    if (!isPathAllowed(real, deps.getScope())) throw new HttpError(403, 'Outside the shared folders');
    return real;
  }

  async function serveAsset(res, name) {
    const root = path.resolve(deps.webDir);
    const file = path.resolve(root, name || 'index.html');
    if (!file.startsWith(root + path.sep)) throw new HttpError(404, 'Not found');
    const data = await fsp.readFile(file).catch(() => {
      throw new HttpError(404, 'Not found');
    });
    res.writeHead(200, { 'Content-Type': ASSET_TYPES[path.extname(file)] ?? 'application/octet-stream', ...SECURITY_HEADERS });
    res.end(data);
  }

  async function serveFile(req, res, filePath, { download }) {
    const stats = await fsp.stat(filePath);
    if (!stats.isFile()) throw new HttpError(400, 'Not a file');
    const headers = {
      'Content-Type': mimeOf(filePath),
      'Accept-Ranges': 'bytes',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${encodeURIComponent(path.basename(filePath))}"`,
      ...SECURITY_HEADERS,
    };
    const range = parseRange(req.headers.range, stats.size);
    if (req.headers.range && !range) {
      res.writeHead(416, { 'Content-Range': `bytes */${stats.size}` });
      res.end();
      return;
    }
    if (range) {
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${stats.size}`, 'Content-Length': range.end - range.start + 1 });
    } else {
      res.writeHead(200, { ...headers, 'Content-Length': stats.size });
    }
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath, range ?? undefined).on('error', () => res.destroy()).pipe(res);
  }

  // Resolves a browser-supplied entry path without following a symlink in its last segment, and returns the absolute path to act on.
  async function resolveEntry(rawPath) {
    if (typeof rawPath !== 'string' || !path.isAbsolute(rawPath)) throw new HttpError(400, 'Path must be absolute');
    const base = path.basename(rawPath);
    if (!base || base === '.' || base === '..') throw new HttpError(400, 'Invalid path');
    const parent = await authorizedPath(path.dirname(rawPath));
    const entry = path.join(parent, base);
    await fsp.lstat(entry).catch(() => {
      throw new HttpError(404, 'Not found');
    });
    return entry;
  }

  function requireList(value) {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ACTION_ITEMS) {
      throw new HttpError(400, `Choose between 1 and ${MAX_ACTION_ITEMS} items`);
    }
    return value;
  }

  // Creates missing folders one segment at a time, re-checking scope after each so a symlink can't lead outside.
  async function ensureFolders(dir, segments, verify = authorizedPath) {
    let current = dir;
    for (const segment of segments) {
      const next = path.join(current, segment);
      await fsp.mkdir(next).catch((error) => {
        if (error.code !== 'EEXIST') throw new HttpError(400, 'Could not create folder');
      });
      current = await verify(next);
      if (!(await fsp.stat(current)).isDirectory()) throw new HttpError(400, 'A file already has this name');
    }
    return current;
  }

  // Streams a request body into a new file under dir. rawName may contain sub-folders, which are created as needed.
  async function storeUpload(req, dir, rawName, verify) {
    const segments = splitRelativeName(rawName);
    if (!segments) throw new HttpError(400, 'Invalid file name');
    const fileName = segments.pop();
    const parent = await ensureFolders(dir, segments, verify);
    const { name, handle } = await openAvailableFile(parent, fileName);
    try {
      await pipeline(req, handle.createWriteStream());
    } catch (error) {
      await fsp.rm(path.join(parent, name), { force: true });
      throw error;
    }
    return name;
  }

  async function handleUpload(req, res, url) {
    const dir = await authorizedPath(url.searchParams.get('dir'));
    if (!(await fsp.stat(dir)).isDirectory()) throw new HttpError(400, 'Not a folder');
    const name = await storeUpload(req, dir, url.searchParams.get('name'), authorizedPath);
    sendJson(res, 200, { ok: true, name });
  }

  async function handleTransfer(req, res) {
    const body = await readJson(req, MAX_ACTION_BYTES);
    if (body.op !== 'copy' && body.op !== 'cut') throw new HttpError(400, 'Unknown action');
    const rawSources = requireList(body.sources);
    const dest = await authorizedPath(body.dest);
    if (!(await fsp.stat(dest)).isDirectory()) throw new HttpError(400, 'Destination is not a folder');
    const scope = deps.getScope();
    const sources = [];
    for (const raw of rawSources) {
      const source = await resolveEntry(raw);
      if (body.op === 'cut' && isShareRoot(source, scope)) throw new HttpError(400, 'Shared folders cannot be moved');
      if (isSameOrInside(dest, source)) throw new HttpError(400, 'A folder cannot be placed inside itself');
      sources.push(source);
    }
    let count = 0;
    for (const source of sources) {
      if (body.op === 'cut' && path.dirname(source) === dest) continue;
      const target = await transferEntry(body.op, source, dest);
      recordUndo(body.op === 'cut' ? { type: 'move', from: source, to: target } : { type: 'copy', to: target });
      count += 1;
    }
    sendJson(res, 200, { ok: true, count });
  }

  async function handleMkdir(req, res) {
    const body = await readJson(req);
    const dir = await authorizedPath(body.dir);
    if (!(await fsp.stat(dir)).isDirectory()) throw new HttpError(400, 'Not a folder');
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name === '.' || name === '..' || /[\\/\0]/.test(name)) throw new HttpError(400, 'Invalid folder name');
    try {
      await fsp.mkdir(path.join(dir, name));
    } catch (error) {
      if (error.code === 'EEXIST') throw new HttpError(409, 'A file or folder with this name already exists');
      throw new HttpError(400, 'Could not create folder');
    }
    sendJson(res, 200, { ok: true, name });
  }

  async function handleCreateFile(req, res) {
    const body = await readJson(req);
    const dir = await authorizedPath(body.dir);
    if (!(await fsp.stat(dir)).isDirectory()) throw new HttpError(400, 'Not a folder');
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name === '.' || name === '..' || /[\\/\0]/.test(name)) throw new HttpError(400, 'Invalid file name');
    try {
      await fsp.writeFile(path.join(dir, name), '', { flag: 'wx' });
    } catch (error) {
      if (error.code === 'EEXIST') throw new HttpError(409, 'A file or folder with this name already exists');
      throw new HttpError(400, 'Could not create file');
    }
    sendJson(res, 200, { ok: true, name });
  }

  // Saves edited text. Only text files that fit the editor's size limit can be written from the web view.
  async function handleWriteText(req, res) {
    const body = await readJson(req, MAX_TEXT_EDIT_BYTES * 2);
    const file = await authorizedPath(body.path);
    const stats = await fsp.stat(file);
    if (!stats.isFile()) throw new HttpError(400, 'Not a file');
    if (kindOf(path.basename(file), false) !== 'text') throw new HttpError(400, 'Only text files can be edited');
    if (stats.size > MAX_TEXT_EDIT_BYTES) throw new HttpError(413, 'This file is too large to edit in the web view');
    if (typeof body.content !== 'string') throw new HttpError(400, 'Missing content');
    if (Buffer.byteLength(body.content, 'utf8') > MAX_TEXT_EDIT_BYTES) throw new HttpError(413, 'This text is too large to save here');
    await fsp.writeFile(file, body.content, 'utf8');
    sendJson(res, 200, { ok: true });
  }

  async function handleRename(req, res) {
    const body = await readJson(req);
    const source = await resolveEntry(body.path);
    if (isShareRoot(source, deps.getScope())) throw new HttpError(400, 'Shared folders cannot be renamed');
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name === '.' || name === '..' || /[\\/\0]/.test(name)) throw new HttpError(400, 'Invalid name');
    const target = path.join(path.dirname(source), name);
    if (target !== source && (await fsp.lstat(target).then(() => true, () => false))) {
      throw new HttpError(409, 'A file or folder with this name already exists');
    }
    if (target !== source) {
      await fsp.rename(source, target);
      recordUndo({ type: 'move', from: source, to: target });
    }
    sendJson(res, 200, { ok: true, name });
  }

  // Copies each item beside the original. transferEntry picks "name (2).ext" when the name is taken.
  async function handleDuplicate(req, res) {
    const body = await readJson(req, MAX_ACTION_BYTES);
    const scope = deps.getScope();
    const sources = [];
    for (const raw of requireList(body.paths)) {
      const source = await resolveEntry(raw);
      if (isShareRoot(source, scope)) throw new HttpError(400, 'Shared folders cannot be duplicated');
      sources.push(source);
    }
    for (const source of sources) {
      const target = await transferEntry('copy', source, path.dirname(source));
      recordUndo({ type: 'copy', to: target });
    }
    sendJson(res, 200, { ok: true, count: sources.length });
  }

  // First free "<base><ext>", then "<base> 2<ext>", and so on.
  async function uniqueSiblingPath(dir, base, ext) {
    for (let i = 1; ; i += 1) {
      const target = path.join(dir, i === 1 ? `${base}${ext}` : `${base} ${i}${ext}`);
      if (!(await exists(target))) return target;
    }
  }

  async function handleArchive(req, res) {
    const body = await readJson(req, MAX_ACTION_BYTES);
    const sources = [];
    for (const raw of requireList(body.paths)) {
      const source = await resolveEntry(raw);
      if (isShareRoot(source, deps.getScope())) throw new HttpError(400, 'Shared folders cannot be zipped');
      sources.push(source);
    }
    const parent = path.dirname(sources[0]);
    if (sources.some((source) => path.dirname(source) !== parent)) throw new HttpError(400, 'Choose items in the same folder to zip');
    const base = sources.length === 1 ? path.basename(sources[0]) : 'Archive';
    const target = await uniqueSiblingPath(parent, base, '.zip');
    try {
      await execFileAsync(ZIP_BIN, ['-r', '-q', target, ...sources.map((source) => `./${path.basename(source)}`)], { cwd: parent, timeout: ARCHIVE_TIMEOUT_MS });
    } catch {
      await fsp.rm(target, { force: true }).catch(() => {});
      throw new HttpError(500, 'Could not create the zip');
    }
    recordUndo({ type: 'copy', to: target });
    sendJson(res, 200, { ok: true, name: path.basename(target) });
  }

  async function handleExtract(req, res) {
    const body = await readJson(req);
    const source = await resolveEntry(body.path);
    if (!/\.zip$/i.test(source) || !(await fsp.stat(source)).isFile()) throw new HttpError(400, 'Only .zip files can be extracted');
    // Symlink entries can point outside the new folder, so refuse archives that contain them.
    const listing = await execFileAsync(UNZIP_BIN, ['-Z', '-l', source], { timeout: ARCHIVE_TIMEOUT_MS }).catch(() => null);
    if (!listing) throw new HttpError(400, 'Could not read this zip');
    if (/^l[rwxsStT-]{9}/m.test(listing.stdout)) throw new HttpError(400, 'Zips that contain symbolic links cannot be extracted');
    const target = await uniqueSiblingPath(path.dirname(source), path.basename(source).replace(/\.zip$/i, ''), '');
    await fsp.mkdir(target);
    try {
      // -n never overwrites, and unzip strips absolute and ".." entry paths.
      await execFileAsync(UNZIP_BIN, ['-q', '-n', source, '-d', target], { timeout: ARCHIVE_TIMEOUT_MS });
    } catch {
      await fsp.rm(target, { recursive: true, force: true }).catch(() => {});
      throw new HttpError(400, 'Could not extract this zip');
    }
    recordUndo({ type: 'copy', to: target });
    sendJson(res, 200, { ok: true, name: path.basename(target) });
  }

  // Deleted items go to Folio Trash, not the Mac Trash, so they can be restored from the web view.
  async function handleTrash(req, res) {
    const body = await readJson(req, MAX_ACTION_BYTES);
    const rawPaths = requireList(body.paths);
    const scope = deps.getScope();
    const targets = [];
    for (const raw of rawPaths) {
      const entry = await resolveEntry(raw);
      if (isShareRoot(entry, scope)) throw new HttpError(400, 'Shared folders cannot be moved to Trash');
      targets.push(entry);
    }
    for (const target of targets) await deps.trash.add(target);
    sendJson(res, 200, { ok: true, count: targets.length });
  }

  // Reverses the last move, rename, copy or duplicate. A copy goes to Folio Trash rather than being deleted outright.
  // The entry is taken off the stack while it runs and put back if it fails, so the user can retry.
  async function handleUndo(req, res) {
    const action = undoStack.pop();
    if (!action) throw new HttpError(409, 'Nothing to undo');
    try {
      if (action.type === 'move') {
        if (!(await exists(action.to))) throw new HttpError(409, 'The item was moved or deleted, so it cannot be undone');
        if (await exists(action.from)) throw new HttpError(409, 'Something already exists at the original location');
        await authorizedPath(path.dirname(action.from));
        await moveEntry(action.to, action.from);
      } else {
        if (!(await exists(action.to))) throw new HttpError(409, 'The copy was moved or deleted, so it cannot be undone');
        await deps.trash.add(action.to);
      }
    } catch (error) {
      undoStack.push(action);
      throw error;
    }
    sendJson(res, 200, { ok: true });
  }

  async function handleTrashList(req, res) {
    const items = (await deps.trash.list()).map(({ id, name, originalPath, isDirectory, deletedMs }) => ({
      id,
      name,
      originalPath,
      isDirectory,
      deletedMs,
    }));
    sendJson(res, 200, { items });
  }

  // Makes sure the original folder exists again. Missing folders are recreated only when the nearest existing ancestor is in scope.
  async function ensureRestoreFolder(parent) {
    let existing = parent;
    while (!(await exists(existing))) {
      const up = path.dirname(existing);
      if (up === existing) break;
      existing = up;
    }
    await authorizedPath(existing);
    if (!(await exists(parent))) await fsp.mkdir(parent, { recursive: true });
    await authorizedPath(parent);
  }

  async function handleTrashRestore(req, res) {
    const body = await readJson(req, MAX_ACTION_BYTES);
    const ids = requireList(body.ids);
    let count = 0;
    const failed = [];
    for (const id of ids) {
      const record = await deps.trash.find(id);
      if (!record) {
        failed.push({ name: id, error: 'No longer in Folio Trash' });
        continue;
      }
      try {
        const parent = path.dirname(record.originalPath);
        await ensureRestoreFolder(parent);
        await deps.trash.restore(id, parent);
        count += 1;
      } catch (error) {
        failed.push({ name: record.name, error: error instanceof HttpError ? error.message : 'Could not restore' });
      }
    }
    sendJson(res, 200, { ok: failed.length === 0, count, failed });
  }

  async function handleTrashDelete(req, res) {
    const body = await readJson(req, MAX_ACTION_BYTES);
    const ids = body.all === true ? null : requireList(body.ids);
    const count = await deps.trash.purge(ids);
    sendJson(res, 200, { ok: true, count });
  }

  function serveZip(req, res, dir) {
    if (dir === path.sep) throw new HttpError(400, 'Choose a folder inside the disk to download');
    const name = path.basename(dir);
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(name)}.zip"`,
      ...SECURITY_HEADERS,
    });
    const zip = spawn(ZIP_BIN, ['-r', '-q', '-', `./${name}`], { cwd: path.dirname(dir) });
    zip.on('error', () => res.destroy());
    res.on('close', () => zip.kill());
    zip.stdout.pipe(res);
  }

  const clientIp = (req) => normalizeIp(req.socket.remoteAddress);

  async function handleLogin(req, res) {
    const ip = clientIp(req);
    const now = Date.now();
    const state = failures.get(ip);
    if (state?.lockedUntil > now) throw new HttpError(429, 'Too many attempts. Try again later.');
    const body = await readJson(req);
    const ok = typeof body.password === 'string' && (await deps.verifyLogin(body.password));
    if (!ok) {
      // A finished lockout starts a fresh count instead of re-locking on the next typo.
      const previous = state?.lockedUntil && state.lockedUntil <= now ? 0 : (state?.count ?? 0);
      const count = previous + 1;
      failures.set(ip, { count, lockedUntil: count >= MAX_FAILED_LOGINS ? now + LOCKOUT_MS : 0 });
      if (failures.size > MAX_TRACKED_LOGIN_IPS) {
        for (const [key, entry] of failures) if (entry.lockedUntil <= now) failures.delete(key);
      }
      recordActivity({ ip, device: deviceFromRequest(req) }, 'Failed sign-in');
      throw new HttpError(401, 'Wrong password');
    }
    failures.delete(ip);
    const token = crypto.randomBytes(32).toString('base64url');
    const device = deviceFromRequest(req) ?? crypto.randomBytes(16).toString('base64url');
    const session = {
      key: sessionKey(token),
      expiresAt: now + SESSION_TTL_MS,
      device,
      ip,
      userAgent: String(req.headers['user-agent'] ?? '').slice(0, 300),
      lastSeen: now,
    };
    sessions.set(token, session);
    recordActivity(session, 'Signed in');
    sendJson(res, 200, { ok: true }, {
      'Set-Cookie': [
        `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`,
        `${DEVICE_COOKIE}=${device}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${DEVICE_TTL_S}`,
      ],
    });
    deps.onDevicesChanged?.();
  }

  async function handleApi(req, res, url) {
    if (url.pathname === '/api/session') {
      return sendJson(res, 200, { authenticated: Boolean(sessionFromRequest(req)) });
    }
    if (url.pathname === '/api/login' && req.method === 'POST') return handleLogin(req, res);
    if (url.pathname === '/api/logout' && req.method === 'POST') {
      const token = sessionFromRequest(req);
      if (token) {
        recordActivity(sessions.get(token), 'Signed out');
        sessions.delete(token);
      }
      deps.onDevicesChanged?.();
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0` });
    }

    const token = sessionFromRequest(req);
    if (!token) throw new HttpError(401, 'Sign in required');
    const session = sessions.get(token);
    // Read after the handler runs, when the parsed body is available. Failed requests are not recorded.
    res.once('finish', () => {
      const activity = describeActivity(req, url);
      if (activity && res.statusCode < 400) recordActivity(session, activity.action, activity.detail);
    });

    // Browsers can't send this header cross-site without a CORS preflight, which this server never allows.
    if (req.method === 'POST' && req.headers['x-folio-request'] !== '1') throw new HttpError(403, 'Missing request header');
    if (req.method === 'POST' && url.pathname === '/api/upload') return handleUpload(req, res, url);
    if (req.method === 'POST' && url.pathname === '/api/transfer') return handleTransfer(req, res);
    if (req.method === 'POST' && url.pathname === '/api/trash') return handleTrash(req, res);
    if (req.method === 'POST' && url.pathname === '/api/mkdir') return handleMkdir(req, res);
    if (req.method === 'POST' && url.pathname === '/api/create-file') return handleCreateFile(req, res);
    if (req.method === 'POST' && url.pathname === '/api/write') return handleWriteText(req, res);
    if (req.method === 'POST' && url.pathname === '/api/rename') return handleRename(req, res);
    if (req.method === 'POST' && url.pathname === '/api/duplicate') return handleDuplicate(req, res);
    if (req.method === 'POST' && url.pathname === '/api/archive') return handleArchive(req, res);
    if (req.method === 'POST' && url.pathname === '/api/extract') return handleExtract(req, res);
    if (req.method === 'POST' && url.pathname === '/api/undo') return handleUndo(req, res);
    if (req.method === 'POST' && url.pathname === '/api/trash/restore') return handleTrashRestore(req, res);
    if (req.method === 'POST' && url.pathname === '/api/trash/delete') return handleTrashDelete(req, res);
    if (req.method === 'GET' && url.pathname === '/api/trash') return handleTrashList(req, res);
    if (req.method === 'POST' && url.pathname === '/api/bookmarks') {
      const body = await readJson(req, MAX_ACTION_BYTES);
      if (!Array.isArray(body.bookmarks)) throw new HttpError(400, 'Bookmarks must be a list');
      return sendJson(res, 200, { bookmarks: deps.setBookmarks(body.bookmarks) });
    }

    if (req.method === 'POST' && url.pathname === '/api/minimized') {
      const body = await readJson(req, MAX_ACTION_BYTES);
      if (!Array.isArray(body.minimized)) throw new HttpError(400, 'Minimized files must be a list');
      return sendJson(res, 200, { minimized: deps.setMinimized(body.minimized) });
    }
    if (url.pathname === '/api/minimized') return sendJson(res, 200, { minimized: deps.getMinimized() });

    if (url.pathname === '/api/bookmarks') return sendJson(res, 200, { bookmarks: deps.getBookmarks() });
    if (req.method === 'POST' && url.pathname === '/api/settings') {
      const body = await readJson(req, MAX_ACTION_BYTES);
      return sendJson(res, 200, { settings: deps.setSettings(body) });
    }
    if (req.method === 'POST' && url.pathname === '/api/shares') return handleShareCreate(req, res);
    if (req.method === 'POST' && url.pathname === '/api/shares/revoke') {
      const body = await readJson(req);
      deps.setShares(deps.getShares().filter((share) => share.token !== body.token));
      return sendJson(res, 200, { ok: true });
    }
    if (url.pathname === '/api/shares') {
      return sendJson(res, 200, { shares: activeShares(), urls: info?.urls ?? [] });
    }
    if (url.pathname === '/api/settings') return sendJson(res, 200, { settings: deps.getSettings() });
    if (req.method === 'POST' && url.pathname === '/api/tabs') {
      const body = await readJson(req, MAX_ACTION_BYTES);
      return sendJson(res, 200, { tabs: deps.setTabs(body) });
    }
    if (url.pathname === '/api/tabs') return sendJson(res, 200, { tabs: deps.getTabs() });
    if (req.method === 'POST' && url.pathname === '/api/recent') {
      const body = await readJson(req, MAX_ACTION_BYTES);
      const real = await authorizedPath(body.path);
      const stats = await fsp.stat(real);
      const recent = deps.addRecent({ path: real, name: path.basename(real), isDirectory: stats.isDirectory() });
      return sendJson(res, 200, { recent });
    }
    if (url.pathname === '/api/recent') return sendJson(res, 200, { recent: deps.getRecent() });
    if (req.method === 'POST' && url.pathname === '/api/recent/clear') {
      return sendJson(res, 200, { recent: deps.clearRecent() });
    }
    if (url.pathname === '/api/roots') {
      const scope = deps.getScope();
      const roots = scope.fullDisk
        ? [{ name: 'Macintosh HD', path: path.sep }]
        : enabledRoots(scope).map((root) => ({ name: path.basename(root) || root, path: root }));
      const home = os.homedir();
      const places = [
        { name: 'Applications', path: '/Applications' },
        { name: 'Downloads', path: path.join(home, 'Downloads') },
        { name: 'Desktop', path: path.join(home, 'Desktop') },
        { name: 'Documents', path: path.join(home, 'Documents') },
        { name: path.basename(home), path: home },
      ];
      return sendJson(res, 200, { roots, places });
    }
    if (url.pathname === '/api/list') {
      const dir = await authorizedPath(url.searchParams.get('path'));
      const stats = await fsp.stat(dir);
      if (!stats.isDirectory()) throw new HttpError(400, 'Not a folder');
      const showHidden = url.searchParams.get('hidden') === '1';
      return sendJson(res, 200, { path: dir, entries: await listDirectory(dir, { showHidden }) });
    }
    if (url.pathname === '/api/search') {
      const dir = await authorizedPath(url.searchParams.get('path'));
      const stats = await fsp.stat(dir);
      if (!stats.isDirectory()) throw new HttpError(400, 'Not a folder');
      const query = (url.searchParams.get('q') ?? '').trim();
      if (!query || query.length > 200) throw new HttpError(400, 'Enter 1 to 200 characters to search');
      const showHidden = url.searchParams.get('hidden') === '1';
      return sendJson(res, 200, { path: dir, entries: await searchDirectory(dir, query, { showHidden }) });
    }
    if (url.pathname === '/api/file') {
      const file = await authorizedPath(url.searchParams.get('path'));
      return serveFile(req, res, file, { download: url.searchParams.get('download') === '1' });
    }
    if (url.pathname === '/api/info') {
      const target = await authorizedPath(url.searchParams.get('path'));
      return sendJson(res, 200, await describeEntry(target));
    }
    if (url.pathname === '/api/zip') {
      const dir = await authorizedPath(url.searchParams.get('path'));
      if (!(await fsp.stat(dir)).isDirectory()) throw new HttpError(400, 'Not a folder');
      return serveZip(req, res, dir);
    }
    if (url.pathname === '/api/thumb') {
      const file = await authorizedPath(url.searchParams.get('path'));
      const thumb = await deps.thumbnails.thumbnailFor(file).catch(() => null);
      if (!thumb) throw new HttpError(404, 'No thumbnail');
      return serveFile(req, res, thumb, { download: false });
    }
    throw new HttpError(404, 'Not found');
  }

  const activeShares = () => deps.getShares().filter((share) => !share.expiresAt || share.expiresAt > Date.now());

  async function handleShareCreate(req, res) {
    const body = await readJson(req);
    const target = await authorizedPath(body.path);
    const stats = await fsp.stat(target);
    const access = body.access === 'read_upload' ? 'read_upload' : 'read';
    const now = Date.now();
    const expiresAt = body.expiresAt == null ? null : Number(body.expiresAt);
    if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= now || expiresAt > now + MAX_SHARE_DAYS * DAY_MS)) {
      throw new HttpError(400, 'Choose an expiry in the future, up to 5 years');
    }
    const shares = deps.getShares();
    if (shares.length >= MAX_SHARES) throw new HttpError(400, 'Too many share links. Revoke some first.');
    const share = {
      id: crypto.randomBytes(6).toString('hex'),
      token: crypto.randomBytes(24).toString('base64url'),
      path: target,
      name: path.basename(target) || target,
      isDirectory: stats.isDirectory(),
      access,
      expiresAt,
      createdAt: now,
    };
    deps.setShares([...shares, share]);
    sendJson(res, 200, { share, urls: info?.urls ?? [] });
  }

  // Share links are bearer tokens. Each request re-checks expiry and revocation, then keeps paths inside the shared item.
  function findShare(token) {
    const share = deps.getShares().find((item) => item.token === token);
    if (!share) throw new HttpError(404, 'This link is no longer available');
    if (share.expiresAt && share.expiresAt <= Date.now()) throw new HttpError(410, 'This link has expired');
    return share;
  }

  async function shareConfine(share, target) {
    const root = await fsp.realpath(share.path).catch(() => {
      throw new HttpError(404, 'Not found');
    });
    const real = await fsp.realpath(target).catch(() => {
      throw new HttpError(404, 'Not found');
    });
    const inside = share.isDirectory ? isSameOrInside(real, root) : real === root;
    if (!inside || !isPathAllowed(real, deps.getScope())) throw new HttpError(403, 'Outside the shared item');
    return real;
  }

  async function shareTarget(share, rel) {
    if (typeof rel !== 'string' || rel.includes('\0') || path.isAbsolute(rel)) throw new HttpError(400, 'Invalid path');
    if (!share.isDirectory) {
      if (rel) throw new HttpError(400, 'Invalid path');
      return shareConfine(share, share.path);
    }
    const root = await shareConfine(share, share.path);
    return shareConfine(share, path.join(root, rel));
  }

  async function handleShareRequest(req, res, url) {
    const match = /^\/s\/([A-Za-z0-9_-]{32,64})(\/.*)?$/.exec(url.pathname);
    if (!match) throw new HttpError(404, 'Not found');
    const [, token, rest = ''] = match;
    if (rest === '' || rest === '/') {
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      return serveAsset(res, 'share.html');
    }
    const share = findShare(token);
    const rel = url.searchParams.get('p') ?? '';
    if (req.method === 'GET' && rest === '/api/info') {
      return sendJson(res, 200, { name: share.name, isDirectory: share.isDirectory, access: share.access, expiresAt: share.expiresAt });
    }
    if (req.method === 'GET' && rest === '/api/list') {
      const dir = await shareTarget(share, rel);
      if (!share.isDirectory || !(await fsp.stat(dir)).isDirectory()) throw new HttpError(400, 'Not a folder');
      const entries = (await listDirectory(dir)).map(({ name, isDirectory, kind, size, modifiedMs }) => ({ name, isDirectory, kind, size, modifiedMs }));
      return sendJson(res, 200, { entries });
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && rest === '/api/file') {
      const file = await shareTarget(share, rel);
      return serveFile(req, res, file, { download: url.searchParams.get('download') === '1' });
    }
    if (req.method === 'POST' && rest === '/api/upload') {
      if (share.access !== 'read_upload') throw new HttpError(403, 'Uploads are not allowed on this link');
      if (req.headers['x-folio-request'] !== '1') throw new HttpError(403, 'Missing request header');
      const dir = await shareTarget(share, rel);
      if (!share.isDirectory || !(await fsp.stat(dir)).isDirectory()) throw new HttpError(400, 'Not a folder');
      const name = await storeUpload(req, dir, url.searchParams.get('name'), (next) => shareConfine(share, next));
      return sendJson(res, 200, { ok: true, name });
    }
    throw new HttpError(404, 'Not found');
  }

  async function handleRequest(req, res) {
    const url = new URL(req.url, 'https://folio.local');
    try {
      if (isBlocked(req)) throw new HttpError(403, 'This device has been blocked. Ask the Mac owner to unblock it.');
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
      if (url.pathname.startsWith('/s/')) return await handleShareRequest(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      return await serveAsset(res, url.pathname.replace(/^\/+/, ''));
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (!res.headersSent) {
        sendJson(res, status, { error: status === 500 ? 'Something went wrong' : error.message });
      } else {
        res.destroy();
      }
    }
  }

  async function listen(port) {
    return new Promise((resolve, reject) => {
      const onError = (error) => reject(error);
      server.once('error', onError);
      server.listen(port, '0.0.0.0', () => {
        server.off('error', onError);
        resolve(server.address().port);
      });
    });
  }

  return {
    async start(preferredPort) {
      if (server) return info;
      const tls = await deps.getTls();
      server = https.createServer({ cert: tls.cert, key: tls.key }, handleRequest);
      let port;
      try {
        port = await listen(preferredPort);
      } catch (error) {
        if (error.code !== 'EADDRINUSE') {
          server = null;
          throw error;
        }
        // The preferred port is taken, so let the OS pick a free one.
        port = await listen(0);
      }
      const addresses = deps.getAddresses();
      info = { port, addresses, urls: addresses.map((ip) => `https://${ip}:${port}`) };
      return info;
    },
    async stop() {
      if (!server) return;
      sessions.clear();
      failures.clear();
      const closing = server;
      server = null;
      info = null;
      closing.closeAllConnections();
      await new Promise((resolve) => closing.close(() => resolve()));
    },
    isRunning: () => Boolean(server),
    info: () => info,
    activeSessions: () => sessions.size,
    // One entry per device id. Blocked devices stay listed even when they have no open session.
    devices() {
      const byId = new Map();
      for (const session of sessions.values()) {
        const entry = byId.get(session.device) ?? { id: session.device, ip: null, sessions: 0, lastSeen: 0, userAgent: '' };
        entry.sessions += 1;
        if (session.lastSeen >= entry.lastSeen) {
          entry.lastSeen = session.lastSeen;
          entry.userAgent = session.userAgent;
          entry.ip = session.ip;
        }
        byId.set(session.device, entry);
      }
      const blocked = new Set(deps.getBlockedDevices());
      for (const id of blocked) {
        if (!byId.has(id)) byId.set(id, { id, ip: null, sessions: 0, lastSeen: 0, userAgent: '' });
      }
      return [...byId.values()]
        .map((entry) => ({
          id: entry.id,
          ip: entry.ip,
          label: entry.userAgent ? describeClient(entry.userAgent) : 'Unknown device',
          sessions: entry.sessions,
          lastSeen: entry.lastSeen || null,
          blocked: blocked.has(entry.id),
        }))
        .sort((a, b) => Number(b.sessions > 0) - Number(a.sessions > 0) || (b.lastSeen ?? 0) - (a.lastSeen ?? 0));
    },
    blockDevice(id) {
      const blocked = deps.getBlockedDevices();
      if (!blocked.includes(id)) deps.setBlockedDevices([...blocked, id]);
      for (const [token, session] of sessions) {
        if (session.device === id) sessions.delete(token);
      }
      deps.onDevicesChanged?.();
    },
    unblockDevice(id) {
      deps.setBlockedDevices(deps.getBlockedDevices().filter((entry) => entry !== id));
      deps.onDevicesChanged?.();
    },
  };
}

module.exports = { createRemoteServer, SESSION_COOKIE };
