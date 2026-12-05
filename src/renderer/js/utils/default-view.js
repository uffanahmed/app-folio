import { state } from '../state.js';
import { THUMB_SIZES, STORAGE_KEYS } from '../config.js';
import { enabledViews, isViewEnabled } from '../settings.js';

export const resolveDefaultView = () => {
  const configured = state.settings?.defaultView;
  const mode = isViewEnabled(configured?.mode) ? configured.mode : (enabledViews()[0] ?? 'list');
  const thumbSize = THUMB_SIZES.includes(configured?.thumbSize) ? configured.thumbSize : 128;
  return { mode, thumbSize };
};

export const applyDefaultView = () => {
  const view = resolveDefaultView();
  state.viewMode = view.mode;
  state.thumbSize = view.thumbSize;
  localStorage.setItem(STORAGE_KEYS.viewMode, view.mode);
  localStorage.setItem(STORAGE_KEYS.thumbSize, String(view.thumbSize));
  return view;
};
