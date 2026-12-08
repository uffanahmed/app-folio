const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');

// Serves local files to the renderer as media://local/<encoded absolute path>.
// Custom schemes avoid file:// restrictions, and Range support lets <video> seek.
const MEDIA_SCHEME = 'media';

const mediaPrivileges = {
  scheme: MEDIA_SCHEME,
  // corsEnabled lets canvas-based preview generation read media without tainting the canvas.
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
};

const parseRange = (header, size) => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match) return null;
  const [, startText, endText] = match;
  if (startText === '' && endText === '') return null;
  const start = startText === '' ? Math.max(size - Number(endText), 0) : Number(startText);
  const end = endText === '' || startText === '' ? size - 1 : Math.min(Number(endText), size - 1);
  return start <= end && start < size ? { start, end } : null;
};

const toFilePath = (requestUrl) => {
  const { pathname } = new URL(requestUrl);
  return decodeURIComponent(pathname);
};

async function serveFile(request) {
  const filePath = toFilePath(request.url);
  if (!path.isAbsolute(filePath)) return new Response('Bad request', { status: 400 });

  let stats;
  try {
    stats = await fsp.stat(filePath);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (!stats.isFile()) return new Response('Not a file', { status: 404 });

  // Allows canvas reads of media frames in the renderer (used for cached video previews).
  const headers = { 'Content-Type': mimeFor(filePath), 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' };
  const range = parseRange(request.headers.get('range'), stats.size);

  if (request.headers.has('range') && !range) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stats.size}` } });
  }
  if (range) {
    const stream = Readable.toWeb(fs.createReadStream(filePath, { start: range.start, end: range.end }));
    return new Response(stream, {
      status: 206,
      headers: {
        ...headers,
        'Content-Length': String(range.end - range.start + 1),
        'Content-Range': `bytes ${range.start}-${range.end}/${stats.size}`,
      },
    });
  }
  const stream = Readable.toWeb(fs.createReadStream(filePath));
  return new Response(stream, { status: 200, headers: { ...headers, 'Content-Length': String(stats.size) } });
}

const MIME_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  json: 'application/json; charset=utf-8',
  js: 'text/plain; charset=utf-8',
  ts: 'text/plain; charset=utf-8',
  css: 'text/plain; charset=utf-8',
  html: 'text/plain; charset=utf-8',
  log: 'text/plain; charset=utf-8',
};

const mimeFor = (filePath) => MIME_TYPES[path.extname(filePath).slice(1).toLowerCase()] ?? 'application/octet-stream';

const registerMediaProtocol = (protocol) => {
  protocol.handle(MEDIA_SCHEME, serveFile);
};

module.exports = { mediaPrivileges, registerMediaProtocol };
