import { initSearch } from './ui/search.js';
import { initSortMenu } from './ui/sort-menu.js';
import { el } from './dom.js';
import { api } from './api.js';
import { state } from './state.js';
import { navigate, goBack, goForward, goUp, refresh, toggleHidden } from './navigation.js';
import { handleSidebarContextAction, initSidebar, renderSidebar, toggleSidebar } from './ui/sidebar.js';
import { setViewMode, setThumbSize } from './ui/view-options.js';
import { initListHeader } from './ui/list-header.js';
import { initPlaces } from './ui/places.js';
import { initSplitPane } from './ui/split-pane.js';
import { initOperations } from './ui/operations.js';
import { initFolderComparison } from './ui/folder-comparison.js';
import { applyMediaView } from './utils/media-folder.js';
import { applyFolderSort } from './utils/folder-sort.js';
import { applyDefaultView } from './utils/default-view.js';
import { initAddressBar, startEditing } from './ui/address-bar.js';
import { mountIcons } from './ui/icons.js';
import { renderToolbar } from './ui/toolbar.js';
import { initTabs, openTab, closeTab, cycleTab, setTabsEnabled } from './ui/tabs.js';
import { initInfoPanel, toggleInfo } from './ui/info-panel.js';
import { initPanelResizers } from './ui/panel-resize.js';
import { initKeyboard } from './events/keyboard.js';
import { initListEvents } from './events/list-events.js';
import { initMarquee } from './events/marquee.js';
import { initFileDragDrop } from './events/file-drag-drop.js';
import { initFavoriteReorder } from './events/favorite-reorder.js';
import { initZoom } from './events/zoom.js';
import { initGallery } from './views/gallery.js';
import { initColumns } from './views/columns.js';
import { renderList } from './views/file-list.js';
import { selectOnly } from './selection.js';
import { runAction, newFolder } from './actions.js';
import { loadSettings, watchSettings, enabledViews, tabsEnabled } from './settings.js';

const bindToolbar = () => {
  el.sidebarButton.addEventListener('click', toggleSidebar);
  el.back.addEventListener('click', goBack);
  el.forward.addEventListener('click', goForward);
  el.up.addEventListener('click', goUp);
  el.homeButton.addEventListener('click', async () => navigate(state.home));
  el.newFolderButton.addEventListener('click', newFolder);
  el.editPathButton.addEventListener('click', startEditing);
  el.refresh.addEventListener('click', refresh);
  el.hidden.addEventListener('click', toggleHidden);
  el.remoteButton.addEventListener('click', () => api.openRemoteAccess());
  const showRemoteState = (status) => {
    el.remoteButton.classList.toggle('remote-live', Boolean(status?.enabled));
    const connected = (status?.devices ?? []).filter((device) => device.sessions > 0).length;
    if (connected > 0) el.remoteButton.dataset.count = String(connected);
    else delete el.remoteButton.dataset.count;
  };
  api.onRemoteChanged(showRemoteState);
  api.remoteStatus().then(showRemoteState);
  el.copyButton.addEventListener('click', () => runAction('copy'));
  el.cutButton.addEventListener('click', () => runAction('cut'));
  el.duplicateButton.addEventListener('click', () => runAction('duplicate'));
  el.trashButton.addEventListener('click', () => runAction('trash'));
  el.revealButton.addEventListener('click', () => runAction('reveal'));
  el.viewButtons.forEach((btn) => btn.addEventListener('click', () => setViewMode(btn.dataset.view)));
  el.thumbSize.addEventListener('change', () => setThumbSize(Number(el.thumbSize.value)));
};

const onContextAction = (payload) => {
  const { action, source, paths, pasteTarget, openInTabPath, tabId } = payload;
  if (source === 'sidebar') return handleSidebarContextAction(payload);
  return runAction(action, { paths, pasteTarget, openInTabPath, tabId });
};

const bindMenu = () => {
  api.onContextAction(onContextAction);
  api.onFavoritesChanged(() => {
    void renderSidebar(navigate);
  });
  api.onPreviewCacheCleared(() => void refresh());
  api.onBulkRenameChanged(() => { if (!state.search) void refresh(); });

  api.onMenu('menu:back', goBack);
  api.onMenu('menu:forward', goForward);
  api.onMenu('menu:up', goUp);
  api.onMenu('menu:refresh', refresh);
  api.onMenu('menu:toggle-hidden', toggleHidden);
  api.onMenu('menu:toggle-sidebar', toggleSidebar);
  api.onMenu('menu:toggle-info', toggleInfo);
  api.onMenu('menu:new-folder', newFolder);
  api.onMenu('menu:home', async () => navigate(await api.home()));
  api.onMenu('menu:view', setViewMode);
  api.onMenu('menu:cut', () => runAction('cut'));
  api.onMenu('menu:copy', () => runAction('copy'));
  api.onMenu('menu:paste', () => runAction('paste'));
  api.onMenu('menu:select-all', () => runAction('selectAll'));
  api.onMenu('menu:focus-address', startEditing);
  api.onMenu('menu:new-tab', () => tabsEnabled() && openTab(state.home));
  api.onMenu('menu:close-tab', () => closeTab());
  api.onMenu('menu:next-tab', () => cycleTab(1));
  api.onMenu('menu:prev-tab', () => cycleTab(-1));
};

// Re-applied whenever settings or icon sets change in the Settings window.
const applySettings = ({ previous } = {}) => {
  const views = enabledViews();
  if (!views.includes(state.viewMode)) {
    setViewMode(views[0]);
  }
  const defaultViewChanged = previous
    && state.settings.folderViewBehavior === 'default'
    && (
      previous.folderViewBehavior !== 'default'
      || JSON.stringify(previous.defaultView) !== JSON.stringify(state.settings.defaultView)
    );
  if (defaultViewChanged) applyDefaultView();
  const sortChanged = previous && (
    previous.folderSortBehavior !== state.settings.folderSortBehavior
    || JSON.stringify(previous.defaultSort) !== JSON.stringify(state.settings.defaultSort)
  );
  if (sortChanged) applyFolderSort(state.path);
  if (previous && JSON.stringify(previous.mediaFolders) !== JSON.stringify(state.settings.mediaFolders)) {
    applyMediaView(state.entries);
  }
  setTabsEnabled(tabsEnabled());
  renderToolbar();
  renderList();
};

const init = async () => {
  mountIcons();
  await loadSettings();
  state.home = await api.home();
  const views = enabledViews();
  if (!views.includes(state.viewMode)) state.viewMode = views[0];

  initAddressBar();
  initKeyboard();
  initListEvents();
  initMarquee();
  initFileDragDrop();
  initFavoriteReorder();
  initSortMenu();
  initListHeader();
  initSearch();
  initZoom();
  initTabs();
  initInfoPanel();
  initPanelResizers();
  initSidebar();
  initPlaces(navigate);
  initSplitPane();
  initOperations();
  initFolderComparison();
  initGallery();
  initColumns({ navigate, selectOnly });
  bindToolbar();
  bindMenu();
  watchSettings(applySettings);
  await renderSidebar(navigate);
  navigate(state.home);
};

init();
