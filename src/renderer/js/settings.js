import { api } from './api.js';
import { state } from './state.js';
import { VIEW_MODES } from './config.js';
import { pickIconSet } from './utils/icon-resolver.js';

export const enabledViews = () => VIEW_MODES.filter((mode) => state.settings?.views?.[mode] !== false);

export const isViewEnabled = (mode) => enabledViews().includes(mode);

export const isToolEnabled = (tool) => state.settings?.toolbar?.[tool] === true;

export const tabsEnabled = () => state.settings?.tabs === true;

const resolveIconSets = () => {
  state.activeIconSet = pickIconSet(state.iconSets, state.settings?.iconSet);
  state.defaultIconSet = state.iconSets.find((set) => set.isDefault) ?? null;
};

export const loadSettings = async () => {
  const [settings, iconSets] = await Promise.all([api.getSettings(), api.listIconSets()]);
  state.settings = settings;
  state.iconSets = iconSets.sets;
  resolveIconSets();
};

// Settings are edited in a separate window; the main process pushes every change here.
export const watchSettings = (onChange) => {
  api.onSettingsChanged((settings) => {
    state.settings = settings;
    resolveIconSets();
    onChange();
  });
  api.onIconSetsChanged(({ sets }) => {
    state.iconSets = sets;
    resolveIconSets();
    onChange();
  });
};
