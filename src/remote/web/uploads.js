const UPLOAD_WORKERS = 3;

// Dropped entries must be read synchronously, before the browser clears the DataTransfer.
export function filesFromDrop(dataTransfer) {
  const entries = Array.from(dataTransfer.items ?? [], (item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return Promise.resolve(filesFromInput(dataTransfer.files));
  return Promise.all(entries.map(walkEntry)).then((groups) => groups.flat());
}

export function filesFromInput(fileList) {
  return Array.from(fileList ?? [], (file) => ({
    file,
    relPath: file.webkitRelativePath || file.name,
  }));
}

async function walkEntry(entry) {
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    return [{ file, relPath: entry.fullPath.replace(/^\/+/, '') }];
  }
  if (!entry.isDirectory) return [];
  const reader = entry.createReader();
  const children = [];
  // readEntries returns results in batches, so keep calling until it's empty.
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    children.push(...batch);
  }
  const nested = await Promise.all(children.map(walkEntry));
  return nested.flat();
}

// Uploads items into `dir`, a few at a time. Resolves with the names that failed.
export async function uploadFiles(dir, items, onProgress) {
  const failed = [];
  const total = items.reduce((sum, item) => sum + item.file.size, 0);
  let doneBytes = 0;
  let cursor = 0;
  let finished = 0;
  const inFlight = new Map();

  const report = () => onProgress({ sent: doneBytes + [...inFlight.values()].reduce((a, b) => a + b, 0), total, finished, count: items.length });

  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor];
      cursor += 1;
      try {
        await sendOne(dir, item, (loaded) => {
          inFlight.set(item, loaded);
          report();
        });
      } catch (error) {
        failed.push({ name: item.relPath, message: error.message, status: error.status, item });
        if (error.status === 401) return;
      }
      inFlight.delete(item);
      doneBytes += item.file.size;
      finished += 1;
      report();
    }
  }

  await Promise.all(Array.from({ length: Math.min(UPLOAD_WORKERS, items.length) }, worker));
  return { failed };
}

function sendOne(dir, { file, relPath }, onBytes) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const query = new URLSearchParams({ dir, name: relPath });
    xhr.open('POST', `/api/upload?${query}`);
    xhr.setRequestHeader('X-Folio-Request', '1');
    xhr.upload.onprogress = (event) => onBytes(event.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      const error = new Error(readError(xhr) ?? `Upload failed (${xhr.status})`);
      error.status = xhr.status;
      reject(error);
    };
    xhr.onerror = () => reject(new Error('Network error'));
    xhr.send(file);
  });
}

function readError(xhr) {
  try {
    return JSON.parse(xhr.responseText).error;
  } catch {
    return null;
  }
}
