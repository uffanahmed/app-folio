import { api } from './api.js';
import { mountIcons } from './ui/icons.js';
import { applyAppearance, loadColorSchemes } from './utils/color-schemes.js';

const versionRow = (label, value) => {
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = value;
  return [dt, dd];
};

const init = async () => {
  mountIcons();
  const btn = document.getElementById('btn-ok');
  btn.addEventListener('click', () => window.close());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') window.close();
  });
  btn.focus();

  const [info, initialSettings, colors] = await Promise.all([
    api.appInfo(),
    api.getSettings(),
    loadColorSchemes(),
  ]);
  let settings = initialSettings;
  colors.errors.forEach((message) => console.error(message));
  applyAppearance(settings, colors.schemes);
  api.onSettingsChanged((next) => {
    settings = next;
    applyAppearance(settings, colors.schemes);
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    applyAppearance(settings, colors.schemes);
  });
  document.getElementById('app-name').textContent = info.name;
  document.getElementById('app-version').textContent = `Version ${info.version}`;
  document.getElementById('app-description').textContent =
    info.description || 'A fast, feature-rich file explorer for macOS.';
  document.getElementById('app-versions').append(
    ...versionRow('Electron', info.electron),
    ...versionRow('Chromium', info.chrome),
    ...versionRow('Node.js', info.node),
    ...versionRow('Platform', info.platform),
  );
  document.getElementById('app-copyright').textContent = `© ${new Date().getFullYear()} ${info.name}`;
};

init();
