import { state } from '../state.js';
import { isMediaFolder } from './media.js';
import { isViewEnabled } from '../settings.js';

// Overrides the view for media folders, and restores the previous view when leaving one.
// Returns true when the view mode changed.
export const applyMediaView = (entries) => {
  const config = state.settings?.mediaFolders;
  const target = config?.enabled && isMediaFolder(entries) && isViewEnabled(config.view) ? config.view : null;
  const before = state.viewMode;
  if (target) {
    state.mediaRestore ??= { mode: state.viewMode, thumbSize: state.thumbSize };
    state.viewMode = target;
  } else if (state.mediaRestore) {
    state.viewMode = state.mediaRestore.mode;
    state.thumbSize = state.mediaRestore.thumbSize;
    state.mediaRestore = null;
  }
  return state.viewMode !== before;
};

// A manual view change inside a media folder becomes the new normal view.
export const clearMediaRestore = () => {
  state.mediaRestore = null;
};
