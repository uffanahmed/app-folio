import { api } from '../api.js';
import { mediaUrl, mediaKind } from './media.js';

// Long edge of cached thumbnails. Large enough to stay sharp on Retina thumbnail sizes.
export const THUMB_EDGE = 384;
export const FRAME_COUNT = 10;
export const JPEG_QUALITY = 0.82;
// Two jobs at a time keeps decoding from starving scrolling and the UI thread.
const CONCURRENCY = 2;
const LOOKUP_DELAY_MS = 16;
const FRAME_SLOTS = Array.from({ length: FRAME_COUNT }, (_, index) => `frame-${index}`);

// Lookups requested in the same frame are sent to main as one IPC call.
let lookupQueue = [];
let lookupTimer = null;

const flushLookups = async () => {
  const batch = lookupQueue;
  lookupQueue = [];
  lookupTimer = null;
  const statuses = await api.previewStatus(batch.map((item) => item.path)).catch(() => ({}));
  for (const { path, resolve } of batch) resolve(statuses[path] ?? null);
};

const lookupEntry = (filePath) =>
  new Promise((resolve) => {
    lookupQueue.push({ path: filePath, resolve });
    if (lookupTimer === null) lookupTimer = setTimeout(flushLookups, LOOKUP_DELAY_MS);
  });

const jobs = [];
let activeJobs = 0;

const pump = () => {
  while (activeJobs < CONCURRENCY && jobs.length > 0) {
    const job = jobs.shift();
    activeJobs += 1;
    job.run()
      .then(job.resolve, job.reject)
      .finally(() => {
        activeJobs -= 1;
        pump();
      });
  }
};

const runQueued = (run) =>
  new Promise((resolve, reject) => {
    jobs.push({ run, resolve, reject });
    pump();
  });

// Files that could not be decoded are skipped for the rest of the session instead of retried on every scroll.
const unsupported = new Set();
// One pending build per file, so scrolling past the same item twice does not generate it twice.
const pendingBuilds = new Map();

const waitForEvent = (target, eventName) =>
  new Promise((resolve, reject) => {
    const onError = () => {
      target.removeEventListener(eventName, onDone);
      reject(new Error(`Media ${eventName} failed`));
    };
    const onDone = () => {
      target.removeEventListener('error', onError);
      resolve();
    };
    target.addEventListener(eventName, onDone, { once: true });
    target.addEventListener('error', onError, { once: true });
  });

const encodeJpeg = async (source, width, height) => {
  const scale = Math.min(1, THUMB_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
  if (!blob) throw new Error('Could not encode preview');
  return new Uint8Array(await blob.arrayBuffer());
};

const captureImage = async (filePath) => {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = mediaUrl(filePath);
  await image.decode();
  return encodeJpeg(image, image.naturalWidth, image.naturalHeight);
};

const seekTo = async (video, time) => {
  const needsSeek = Math.abs(video.currentTime - time) > 0.01;
  video.currentTime = time;
  if (needsSeek) await waitForEvent(video, 'seeked');
};

// Samples FRAME_COUNT frames evenly from the start (0%) to the end (100%) of the video.
const captureFrames = async (filePath) => {
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.src = mediaUrl(filePath);
  try {
    await waitForEvent(video, 'loadeddata');
    const { duration, videoWidth, videoHeight } = video;
    if (!Number.isFinite(duration) || duration <= 0 || videoWidth === 0) throw new Error('Video has no frames');

    const last = Math.max(0, duration - 0.05);
    const frames = [];
    for (let index = 0; index < FRAME_COUNT; index += 1) {
      const time = Math.min((duration * index) / (FRAME_COUNT - 1), last);
      await seekTo(video, time);
      frames.push(await encodeJpeg(video, videoWidth, videoHeight));
    }
    return frames;
  } finally {
    video.removeAttribute('src');
    video.load();
  }
};

const storeAndUrl = async (key, slot, bytes) => mediaUrl(await api.previewStore(key, slot, bytes));

const buildImagePreview = async (entry, record) => {
  if (record.slots.thumb) return { poster: mediaUrl(record.slots.thumb) };
  const bytes = await runQueued(() => captureImage(entry.path));
  return { poster: await storeAndUrl(record.key, 'thumb', bytes) };
};

const buildVideoPreview = async (entry, record) => {
  const cached = FRAME_SLOTS.map((slot) => record.slots[slot]);
  if (cached.every(Boolean)) return { poster: mediaUrl(cached[1]), frames: cached.map(mediaUrl) };

  const frames = await runQueued(() => captureFrames(entry.path));
  const urls = [];
  for (let index = 0; index < frames.length; index += 1) {
    urls.push(await storeAndUrl(record.key, FRAME_SLOTS[index], frames[index]));
  }
  return { poster: urls[1], frames: urls };
};

const buildPreview = async (entry) => {
  const record = await lookupEntry(entry.path);
  if (!record) return null;
  const kind = mediaKind(entry);
  try {
    if (kind === 'image') return await buildImagePreview(entry, record);
    if (kind === 'video') return await buildVideoPreview(entry, record);
  } catch {
    unsupported.add(entry.path);
  }
  return null;
};

// Resolves to { poster, frames? } URLs for an image or video, or null when no preview can be made.
// Video previews include frames (0% to 100%) for scrubbing.
export const loadPreviewMedia = (entry) => {
  if (unsupported.has(entry.path)) return Promise.resolve(null);
  if (!pendingBuilds.has(entry.path)) {
    const build = buildPreview(entry).finally(() => pendingBuilds.delete(entry.path));
    pendingBuilds.set(entry.path, build);
  }
  return pendingBuilds.get(entry.path);
};
