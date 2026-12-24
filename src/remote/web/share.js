// Public page for a share link. Everything is scoped to the token in the URL, so it never sees the rest of the Mac.
(() => {
  const base = location.pathname.replace(/\/+$/, '');
  const $ = (id) => document.getElementById(id);
  const state = { rel: '', access: 'read', isDirectory: false };

  const setStatus = (message) => {
    $('share-status').textContent = message;
  };

  const request = async (url, options = {}) => {
    const res = await fetch(url, { credentials: 'omit', ...options });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'Something went wrong');
    return body;
  };

  const formatSize = (bytes) => {
    if (!bytes) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
      value /= 1024;
      unit += 1;
    }
    return `${value.toFixed(unit ? 1 : 0)} ${units[unit]}`;
  };

  const itemLink = (href, text) => {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = text;
    link.rel = 'noopener';
    return link;
  };

  const render = (entries) => {
    const list = $('share-list');
    list.replaceChildren();
    if (!entries.length) setStatus('This folder is empty.');
    for (const entry of entries) {
      const item = document.createElement('li');
      item.className = 'share-item';
      const rel = state.rel ? `${state.rel}/${entry.name}` : entry.name;
      const name = document.createElement('span');
      name.className = 'share-name';
      name.textContent = `${entry.isDirectory ? '📁' : '📄'} ${entry.name}`;
      const meta = document.createElement('span');
      meta.className = 'muted small';
      meta.textContent = entry.isDirectory ? 'Folder' : formatSize(entry.size);
      if (entry.isDirectory) {
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'btn';
        open.textContent = 'Open';
        open.addEventListener('click', () => browse(rel));
        item.append(name, meta, open);
      } else {
        const query = `p=${encodeURIComponent(rel)}`;
        item.append(name, meta, itemLink(`${base}/api/file?${query}`, 'View'), itemLink(`${base}/api/file?${query}&download=1`, 'Download'));
      }
      list.append(item);
    }
  };

  const showCrumb = () => {
    const crumb = $('share-crumb');
    crumb.hidden = !state.isDirectory;
    crumb.replaceChildren();
    const root = document.createElement('button');
    root.type = 'button';
    root.className = 'linkish';
    root.textContent = $('share-name').textContent;
    root.addEventListener('click', () => browse(''));
    crumb.append(root);
    if (state.rel) crumb.append(` / ${state.rel}`);
  };

  async function browse(rel) {
    state.rel = rel;
    setStatus('Loading…');
    try {
      const { entries } = await request(`${base}/api/list?p=${encodeURIComponent(rel)}`);
      $('share-list').hidden = false;
      setStatus('');
      showCrumb();
      render(entries);
    } catch (error) {
      setStatus(error.message);
    }
  }

  async function upload(files) {
    let done = 0;
    for (const file of files) {
      setStatus(`Uploading ${file.name}…`);
      const query = `p=${encodeURIComponent(state.rel)}&name=${encodeURIComponent(file.name)}`;
      try {
        await request(`${base}/api/upload?${query}`, { method: 'POST', headers: { 'X-Folio-Request': '1' }, body: file });
        done += 1;
      } catch (error) {
        setStatus(`${file.name}: ${error.message}`);
        return;
      }
    }
    setStatus(`Uploaded ${done} ${done === 1 ? 'file' : 'files'}.`);
    browse(state.rel);
  }

  async function start() {
    try {
      const info = await request(`${base}/api/info`);
      $('share-name').textContent = info.name;
      state.isDirectory = info.isDirectory;
      state.access = info.access;
      const expires = info.expiresAt ? `Expires ${new Date(info.expiresAt).toLocaleString()}` : 'No expiry';
      $('share-meta').textContent = `${info.access === 'read_upload' ? 'Can view and upload' : 'View only'} · ${expires}`;
      if (info.isDirectory && info.access === 'read_upload') $('share-upload-label').hidden = false;
      if (!info.isDirectory) {
        $('share-list').hidden = true;
        setStatus('');
        const link = itemLink(`${base}/api/file`, 'Open file');
        link.className = 'btn';
        $('share-status').replaceChildren(link);
        return;
      }
      await browse('');
    } catch (error) {
      setStatus(error.message);
    }
  }

  $('share-upload').addEventListener('change', (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    if (files.length) upload(files);
  });

  start();
})();
