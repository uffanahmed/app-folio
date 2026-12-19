const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const https = require('node:https');
const crypto = require('node:crypto');
const { isPathAllowed, enabledRoots } = require('./access-rules');
const { listDirectory, parseRange, mimeOf } = require('./browse');

const SESSION_COOKIE = 'folio_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_BODY_BYTES = 4096;
const ASSET_TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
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

// deps:
//   webDir          folder with the browser UI (index.html, app.js, app.css)
//   thumbnails      { thumbnailFor(filePath) } from thumbnails.js
//   getScope        () => { fullDisk, folders }
//   verifyLogin     async (username, password) => boolean
//   getTls          async () => { cert, key }
//   getAddresses    () => string[] of LAN IPv4 addresses
function createRemoteServer(deps) {
  const sessions = new Map(); // token -> expiresAt
  const failures = new Map(); // ip -> { count, lockedUntil }
  let server = null;
  let info = null;

  const sessionFromRequest = (req) => {
    const match = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([A-Za-z0-9_-]+)`).exec(req.headers.cookie ?? '');
    if (!match) return null;
    const expiresAt = sessions.get(match[1]);
    if (!expiresAt || expiresAt < Date.now()) {
      sessions.delete(match[1]);
      return null;
    }
    return match[1];
  };

  const readJson = (req) =>
    new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          reject(new HttpError(413, 'Request too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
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

  const clientIp = (req) => req.socket.remoteAddress ?? 'unknown';

  async function handleLogin(req, res) {
    const ip = clientIp(req);
    const state = failures.get(ip);
    if (state?.lockedUntil > Date.now()) throw new HttpError(429, 'Too many attempts. Try again later.');
    const body = await readJson(req);
    const ok = typeof body.username === 'string' && typeof body.password === 'string'
      && (await deps.verifyLogin(body.username, body.password));
    if (!ok) {
      const count = (state?.count ?? 0) + 1;
      failures.set(ip, { count, lockedUntil: count >= MAX_FAILED_LOGINS ? Date.now() + LOCKOUT_MS : 0 });
      throw new HttpError(401, 'Wrong username or password');
    }
    failures.delete(ip);
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(token, Date.now() + SESSION_TTL_MS);
    sendJson(res, 200, { ok: true }, {
      'Set-Cookie': `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}`,
    });
  }

  async function handleApi(req, res, url) {
    if (url.pathname === '/api/session') {
      return sendJson(res, 200, { authenticated: Boolean(sessionFromRequest(req)) });
    }
    if (url.pathname === '/api/login' && req.method === 'POST') return handleLogin(req, res);
    if (url.pathname === '/api/logout' && req.method === 'POST') {
      const token = sessionFromRequest(req);
      if (token) sessions.delete(token);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0` });
    }

    if (!sessionFromRequest(req)) throw new HttpError(401, 'Sign in required');

    if (url.pathname === '/api/roots') {
      const scope = deps.getScope();
      const roots = scope.fullDisk
        ? [{ name: 'Macintosh HD', path: path.sep }]
        : enabledRoots(scope).map((root) => ({ name: path.basename(root) || root, path: root }));
      return sendJson(res, 200, { roots });
    }
    if (url.pathname === '/api/list') {
      const dir = await authorizedPath(url.searchParams.get('path'));
      const stats = await fsp.stat(dir);
      if (!stats.isDirectory()) throw new HttpError(400, 'Not a folder');
      return sendJson(res, 200, { path: dir, entries: await listDirectory(dir) });
    }
    if (url.pathname === '/api/file') {
      const file = await authorizedPath(url.searchParams.get('path'));
      return serveFile(req, res, file, { download: url.searchParams.get('download') === '1' });
    }
    if (url.pathname === '/api/thumb') {
      const file = await authorizedPath(url.searchParams.get('path'));
      const thumb = await deps.thumbnails.thumbnailFor(file).catch(() => null);
      if (!thumb) throw new HttpError(404, 'No thumbnail');
      return serveFile(req, res, thumb, { download: false });
    }
    throw new HttpError(404, 'Not found');
  }

  async function handleRequest(req, res) {
    const url = new URL(req.url, 'https://folio.local');
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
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
  };
}

module.exports = { createRemoteServer, SESSION_COOKIE };
