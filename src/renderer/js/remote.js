import { api } from './api.js';
import { mountIcons } from './ui/icons.js';
import { applyAppearance, loadColorSchemes } from './utils/color-schemes.js';

const $ = (id) => document.getElementById(id);

const els = {
  password: $('remote-password'),
  credentialsForm: $('credentials-form'),
  credentialsStatus: $('credentials-status'),
  saveCredentials: $('btn-save-credentials'),
  unlockCredentials: $('btn-unlock-credentials'),
  lockBadge: $('lock-badge'),
  enabled: $('remote-enabled'),
  enabledLabel: $('remote-enabled-label'),
  enableHint: $('enable-hint'),
  enableError: $('enable-error'),
  urls: $('remote-urls'),
  hero: $('hero'),
  statusDot: $('status-dot'),
  statusText: $('status-text'),
  tabs: [...document.querySelectorAll('.tab')],
  devicesBadge: $('devices-badge'),
  fullDisk: $('scope-full-disk'),
  folderList: $('folder-list'),
  addFolder: $('btn-add-folder'),
  deviceList: $('device-list'),
  devicesCount: $('devices-count'),
  historyList: $('history-list'),
  historyCount: $('history-count'),
  clearHistory: $('btn-clear-history'),
  historyError: $('history-error'),
};

let state = null;
let activityEntries = [];

const folderName = (folderPath) => folderPath.split('/').filter(Boolean).pop() || folderPath;

const timeAgo = (timestamp) => {
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
};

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
    const row = document.createElement('div');
    row.className = 'url-row';
    const link = document.createElement('code');
    link.className = 'url';
    link.textContent = url;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'icon-btn copy-url';
    copy.dataset.url = url;
    copy.title = 'Copy URL';
    copy.setAttribute('aria-label', `Copy ${url}`);
    copy.innerHTML = '<span data-icon="copy"></span>';
    row.append(link, copy);
    els.urls.append(row);
  }
};

els.urls.addEventListener('click', async (event) => {
  const button = event.target.closest('.copy-url');
  if (!button) return;
  await api.copyRemoteText(button.dataset.url);
  button.classList.add('copied');
  button.title = 'Copied';
  setTimeout(() => {
    button.classList.remove('copied');
    button.title = 'Copy URL';
  }, 1500);
});

const renderDevices = () => {
  const devices = state.devices ?? [];
  const connected = devices.filter((device) => device.sessions > 0).length;
  els.devicesCount.textContent = connected === 1 ? '1 connected' : `${connected} connected`;
  els.devicesBadge.textContent = String(connected);
  els.devicesBadge.hidden = connected === 0;
  els.deviceList.replaceChildren();
  if (!devices.length) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = state.enabled
      ? 'No devices yet. They appear here after they sign in.'
      : 'Turn on Remote Access to see connected devices.';
    els.deviceList.append(empty);
    return;
  }
  for (const device of devices) {
    const item = document.createElement('li');
    item.className = `folder-item device-item${device.blocked ? ' blocked' : ''}`;

    const info = document.createElement('div');
    info.className = 'device-info';
    const name = document.createElement('strong');
    name.textContent = device.label;
    const meta = document.createElement('small');
    const status = device.blocked ? 'Blocked' : device.sessions > 0 ? 'Connected' : 'Signed out';
    const seen = device.lastSeen ? ` · last seen ${timeAgo(device.lastSeen)}` : '';
    meta.textContent = `${device.ip || 'Not connected'} · ${status}${seen}`;
    info.append(name, meta);

    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'btn device-action';
    action.textContent = device.blocked ? 'Unblock' : 'Block';
    action.addEventListener('click', async () => {
      action.disabled = true;
      try {
        state = device.blocked
          ? await api.unblockRemoteDevice(device.id)
          : await api.blockRemoteDevice(device.id);
        render();
      } catch (error) {
        showText(els.enableError, error.message, true);
        action.disabled = false;
      }
    });

    item.append(info, action);
    els.deviceList.append(item);
  }
};

const renderHistory = () => {
  els.historyCount.textContent = activityEntries.length === 1 ? '1 entry' : `${activityEntries.length} entries`;
  els.clearHistory.disabled = activityEntries.length === 0;
  els.historyList.replaceChildren();
  if (!activityEntries.length) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = 'No activity yet. Sign-ins and actions in the browser appear here.';
    els.historyList.append(empty);
    return;
  }

  // Entries are newest first, so each session's entries form a run that gets one header.
  let currentKey;
  for (const entry of activityEntries) {
    const key = entry.sessionKey ?? 'none';
    if (key !== currentKey) {
      currentKey = key;
      const header = document.createElement('li');
      header.className = 'history-session';
      header.textContent = entry.sessionKey
        ? `${entry.ip || 'Unknown address'} · ${entry.device ? 'Browser ' + entry.device.slice(0, 6) : 'Browser'}`
        : 'System';
      els.historyList.append(header);
    }
    const item = document.createElement('li');
    item.className = 'history-entry';
    const action = document.createElement('strong');
    action.textContent = entry.action;
    const detail = document.createElement('small');
    const when = new Date(entry.at).toLocaleString();
    detail.textContent = entry.detail ? `${entry.detail} · ${when}` : when;
    item.append(action, detail);
    els.historyList.append(item);
  }
};

const clearHistoryLog = async () => {
  showText(els.historyError, '');
  els.clearHistory.disabled = true;
  try {
    activityEntries = await api.clearRemoteHistory();
    renderHistory();
  } catch (error) {
    showText(els.historyError, error.message, true);
    renderHistory();
  }
};

els.clearHistory.addEventListener('click', clearHistoryLog);

const showTab = (name) => {
  for (const tab of els.tabs) {
    const selected = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(`panel-${tab.dataset.tab}`).hidden = !selected;
  }
};

els.tabs.forEach((tab) => {
  tab.addEventListener('click', () => showTab(tab.dataset.tab));
});

// Arrow keys move between tabs, as in the native segmented control.
document.querySelector('.tabs').addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  const index = els.tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true');
  const next = els.tabs[(index + (event.key === 'ArrowRight' ? 1 : els.tabs.length - 1)) % els.tabs.length];
  next.focus();
  showTab(next.dataset.tab);
});

const render = () => {
  if (!state) return;
  const hasCredentials = state.configured;
  const locked = hasCredentials && !state.unlocked;
  els.password.disabled = locked;
  els.password.placeholder = locked ? 'Locked' : hasCredentials ? 'Enter a new password' : 'Set a password';
  els.saveCredentials.disabled = locked;
  els.saveCredentials.textContent = hasCredentials ? 'Save new password' : 'Save password';
  els.unlockCredentials.hidden = !locked;
  els.lockBadge.hidden = !locked;
  els.enabled.checked = state.enabled;
  els.enabledLabel.textContent = state.enabled ? 'On' : 'Off';
  els.hero.classList.toggle('needs-credentials', !hasCredentials);
  els.enableHint.textContent = hasCredentials
    ? 'Starting the server asks for Touch ID or your Mac password.'
    : 'Save a password first.';
  els.hero.classList.toggle('on', state.enabled);
  els.statusText.textContent = state.enabled
    ? `Sharing on port ${state.port} · ${state.urls.length} ${state.urls.length === 1 ? 'address' : 'addresses'}`
    : 'Off · Not reachable from other devices';
  els.fullDisk.checked = state.scope.fullDisk;
  els.folderList.classList.toggle('dimmed', state.scope.fullDisk);
  renderFolders();
  renderUrls();
  renderDevices();
  mountIcons();
};

els.credentialsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const password = els.password.value;
  showText(els.credentialsStatus, 'Saving…');
  try {
    state = await api.setRemoteCredentials(password);
    els.password.value = '';
    showText(els.credentialsStatus, 'Saved and locked. Any open browser sessions were signed out.');
    render();
  } catch (error) {
    showText(els.credentialsStatus, error.message, true);
  }
});

els.unlockCredentials.addEventListener('click', async () => {
  showText(els.credentialsStatus, 'Waiting for your Mac password…');
  try {
    state = await api.unlockRemoteCredentials();
    showText(els.credentialsStatus, 'Unlocked for 5 minutes. Enter a new password and save.');
  } catch (error) {
    showText(els.credentialsStatus, error.message, true);
  }
  render();
});

els.enabled.addEventListener('change', async () => {
  const wantOn = els.enabled.checked;
  showText(els.enableError, '');
  if (wantOn && !state.configured) {
    showText(els.enableError, 'Save a password first.', true);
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

api.onRemoteHistoryChanged((next) => {
  activityEntries = next;
  renderHistory();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.close();
});

// "Last seen" times go stale between server events, so the list refreshes while this window is open.
setInterval(async () => {
  if (!state?.enabled) return;
  try {
    state = await api.remoteStatus();
    renderDevices();
  } catch {
    // The next tick or a status event will try again.
  }
}, 10000);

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
  activityEntries = await api.remoteHistory();
  // First-time users start on the password step; returning users land on connected devices.
  showTab(state.configured ? 'devices' : 'access');
  render();
  renderHistory();
};

init();
