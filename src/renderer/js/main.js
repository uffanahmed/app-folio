import { el } from './dom.js';
import { api } from './api.js';
import { state } from './state.js';
import { navigate, goBack, goForward, goUp, refresh, toggleHidden } from './navigation.js';
import { renderSidebar, toggleSidebar } from './ui/sidebar.js';
import { setViewMode, setThumbSize, sortBy } from './ui/view-options.js';
import { initAddressBar, startEditing } from './ui/address-bar.js';
import { mountIcons } from './ui/icons.js';
import { initKeyboard } from './events/keyboard.js';
import { initListEvents } from './events/list-events.js';
import { initQuickLook } from './ui/quick-look.js';
import { runAction, newFolder } from './actions.js';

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
  el.sortButtons.forEach((btn) => btn.addEventListener('click', () => sortBy(btn.dataset.sort)));
  el.viewButtons.forEach((btn) => btn.addEventListener('click', () => setViewMode(btn.dataset.view)));
  el.thumbSize.addEventListener('change', () => setThumbSize(Number(el.thumbSize.value)));
};

const bindMenu = () => {
  api.onContextAction(({ action, paths, pasteTarget }) => runAction(action, { paths, pasteTarget }));

  api.onMenu('menu:back', goBack);
  api.onMenu('menu:forward', goForward);
  api.onMenu('menu:up', goUp);
  api.onMenu('menu:refresh', refresh);
  api.onMenu('menu:toggle-hidden', toggleHidden);
  api.onMenu('menu:toggle-sidebar', toggleSidebar);
  api.onMenu('menu:new-folder', newFolder);
  api.onMenu('menu:home', async () => navigate(await api.home()));
  api.onMenu('menu:view', setViewMode);
  api.onMenu('menu:cut', () => runAction('cut'));
  api.onMenu('menu:copy', () => runAction('copy'));
  api.onMenu('menu:paste', () => runAction('paste'));
  api.onMenu('menu:select-all', () => runAction('selectAll'));
  api.onMenu('menu:focus-address', startEditing);
};

const init = async () => {
  mountIcons();
  state.home = await api.home();
  initAddressBar();
  initKeyboard();
  initQuickLook();
  initListEvents();
  bindToolbar();
  bindMenu();
  await renderSidebar(navigate);
  navigate(state.home);
};

init();
