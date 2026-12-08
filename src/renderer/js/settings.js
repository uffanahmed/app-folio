import { api } from './api.js';
import { state } from './state.js';
import { VIEW_MODES } from './config.js';
import { pickIconSet } from './utils/icon-resolver.js';
import { applyAppearance, loadColorSchemes } from './utils/color-schemes.js';

export const enabledViews = () => VIEW_MODES.filter((mode) => state.settings?.views?.[mode] !== false);

export const isViewEnabled = (mode) => enabledViews().includes(mode);

export const isToolEnabled = (tool) => state.settings?.toolbar?.[tool] === true;

export const tabsEnabled = () => state.settings?.tabs === true;

export const tabPathEnabled = () => state.settings?.tabPath === true;

export const videoPreviewSettings = () => state.settings?.videoPreview ?? { enabled: false, mode: 'hover' };

const resolveIconSets = () => {
  state.activeIconSet = pickIconSet(state.iconSets, state.settings?.iconSet);
  state.defaultIconSet = state.iconSets.find((set) => set.isDefault) ?? null;
};

export const loadSettings = async () => {
  const [settings, iconSets, colors] = await Promise.all([
    api.getSettings(),
    api.listIconSets(),
    loadColorSchemes(),
  ]);
  state.settings = settings;
  state.iconSets = iconSets.sets;
  state.colorSchemes = colors.schemes;
  colors.errors.forEach((message) => console.error(message));
  resolveIconSets();
  applyAppearance(settings, state.colorSchemes);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    applyAppearance(state.settings, state.colorSchemes);
  });
};

// Settings are edited in a separate window; the main process pushes every change here.
export const watchSettings = (onChange) => {
  api.onSettingsChanged((settings) => {
    const previous = state.settings;
    state.settings = settings;
    resolveIconSets();
    applyAppearance(settings, state.colorSchemes);
    onChange({ previous, settings });
  });
  api.onIconSetsChanged(({ sets }) => {
    state.iconSets = sets;
    resolveIconSets();
    onChange();
  });
};
