export const createPaneTab = (path) => ({
  history: [path], index: 0, entries: [], selected: new Set(),
});

export const panePath = (tab) => tab.history[tab.index];

export const recordPanePath = (tab, path, index = null) => {
  if (index !== null) tab.index = index;
  else if (path !== panePath(tab)) {
    tab.history.splice(tab.index + 1, tab.history.length, path);
    tab.index = tab.history.length - 1;
  }
};
