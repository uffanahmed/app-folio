import { api } from './api.js';
import { mountIcons } from './ui/icons.js';
import { applyAppearance, loadColorSchemes } from './utils/color-schemes.js';

const $ = (id) => document.getElementById(id);

const els = {
  username: $('remote-username'),
  password: $('remote-password'),
  credentialsForm: $('credentials-form'),
  credentialsStatus: $('credentials-status'),
  enabled: $('remote-enabled'),
  enabledLabel: $('remote-enabled-label'),
  enableHint: $('enable-hint'),
  enableError: $('enable-error'),
  urls: $('remote-urls'),
  cardEnable: $('card-enable'),
  fullDisk: $('scope-full-disk'),
  folderList: $('folder-list'),
  addFolder: $('btn-add-folder'),
};

let state = null;

const folderName = (folderPath) => folderPath.split('/').filter(Boolean).pop() || folderPath;

const showText = (el, message, isError = false) => {
  el.textContent = message || '';
  el.classList.toggle('error', isError);
  el.hidden = !message;
};

// Scope is saved as one object so the main process can validate every folder together.
const saveScope = async (scope) => {
  try {
    state = await api.updateRemoteScope(scope);
    render();
  } catch (error) {
    showText(els.enableError, error.message, true);
  }
};

const currentScope = () => ({
  fullDisk: state.scope.fullDisk,
  folders: state.scope.folders.map((folder) => ({ ...folder })),
});

const renderFolders = () => {
  els.folderList.replaceChildren();
  if (!state.scope.folders.length) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = 'No folders yet. Add one below.';
    els.folderList.append(empty);
    return;
  }
  for (const folder of state.scope.folders) {
    const item = document.createElement('li');
    item.className = 'folder-item';

    const label = document.createElement('label');
    label.className = 'check';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = folder.enabled;
    box.addEventListener('change', () => {
      const scope = currentScope();
      scope.folders.find((f) => f.path === folder.path).enabled = box.checked;
      saveScope(scope);
    });
    const text = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = folderName(folder.path);
    const full = document.createElement('small');
    full.textContent = folder.path;
    text.append(name, full);
    label.append(box, text);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn remove';
    remove.title = 'Remove from shared locations';
    remove.setAttribute('aria-label', `Remove ${folderName(folder.path)}`);
    remove.dataset.icon = 'close';
    remove.addEventListener('click', () => {
      const scope = currentScope();
      scope.folders = scope.folders.filter((f) => f.path !== folder.path);
      saveScope(scope);
    });

    item.append(label, remove);
    els.folderList.append(item);
  }
  mountIcons();
};

const renderUrls = () => {
  els.urls.replaceChildren();
  if (!state.enabled) {
    els.urls.hidden = true;
    return;
  }
  els.urls.hidden = false;
  const heading = document.createElement('p');
  heading.className = 'hint';
  heading.textContent = `Open one of these in a browser on the same network. Port ${state.port}.`;
  els.urls.append(heading);
  for (const url of state.urls) {
    const link = document.createElement('code');
    link.className = 'url';
    link.textContent = url;
    els.urls.append(link);
  }
};

const render = () => {
  if (!state) return;
  const hasCredentials = state.configured;
  if (document.activeElement !== els.username && !els.username.value) {
    els.username.value = state.username || '';
  }
  els.enabled.checked = state.enabled;
  els.enabledLabel.textContent = state.enabled ? 'On' : 'Off';
  els.cardEnable.classList.toggle('needs-credentials', !hasCredentials);
  els.enableHint.textContent = hasCredentials
    ? 'Starting the server asks for your Mac password.'
    : 'Save a username and password first.';
  els.cardEnable.classList.toggle('on', state.enabled);
  els.fullDisk.checked = state.scope.fullDisk;
  els.folderList.classList.toggle('dimmed', state.scope.fullDisk);
  renderFolders();
  renderUrls();
  mountIcons();
};

els.credentialsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = els.username.value.trim();
  const password = els.password.value;
  showText(els.credentialsStatus, 'Saving…');
  try {
    state = await api.setRemoteCredentials(username, password);
    els.password.value = '';
    showText(els.credentialsStatus, 'Saved. Any open browser sessions were signed out.');
    render();
  } catch (error) {
    showText(els.credentialsStatus, error.message, true);
  }
});

els.enabled.addEventListener('change', async () => {
  const wantOn = els.enabled.checked;
  showText(els.enableError, '');
  if (wantOn && !state.configured) {
    showText(els.enableError, 'Save a username and password first.', true);
    render();
    return;
  }
  try {
    state = wantOn ? await api.enableRemoteAccess() : await api.disableRemoteAccess();
  } catch (error) {
    // Put the switch back to the real state so it never lies about the server.
    showText(els.enableError, error.message, true);
  }
  render();
});

els.fullDisk.addEventListener('change', () => {
  const scope = currentScope();
  scope.fullDisk = els.fullDisk.checked;
  saveScope(scope);
});

els.addFolder.addEventListener('click', async () => {
  const picked = await api.pickRemoteFolder();
  if (!picked) return;
  const scope = currentScope();
  const existing = scope.folders.find((f) => f.path === picked);
  if (existing) existing.enabled = true;
  else scope.folders.push({ path: picked, enabled: true });
  saveScope(scope);
});

api.onRemoteChanged((next) => {
  state = next;
  render();
});

const init = async () => {
  mountIcons();
  const [initialSettings, colors] = await Promise.all([api.getSettings(), loadColorSchemes()]);
  colors.errors.forEach((message) => console.error(message));
  let settings = initialSettings;
  applyAppearance(settings, colors.schemes);
  api.onSettingsChanged((next) => {
    settings = next;
    applyAppearance(settings, colors.schemes);
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    applyAppearance(settings, colors.schemes);
  });
  state = await api.remoteStatus();
  render();
};

init();
