import { api } from '../api.js';
import { state } from '../state.js';
import { emit } from '../events/bus.js';

// Drops search results and restores the view the user had before searching.
// The caller reloads the folder listing. Returns true when results were showing.
export const leaveSearchResults = () => {
  const search = state.search;
  if (!search) return false;
  if (search.running) api.cancelSearch(search.id);
  state.viewMode = search.savedView.mode;
  state.thumbSize = search.savedView.thumbSize;
  // Virtual folders such as Recents use their own sort; put the folder's back.
  ['sortKey', 'sortDesc', 'groupKey'].forEach((key) => {
    if (key in search.savedView) state[key] = search.savedView[key];
  });
  state.search = null;
  emit('search-ended');
  return true;
};
