const { Menu, shell, clipboard, BrowserWindow } = require('electron');
const { spawn } = require('node:child_process');

const isMac = process.platform === 'darwin';

const VIEW_ITEMS = [
  { mode: 'list', label: 'List', accelerator: 'CmdOrCtrl+1' },
  { mode: 'icons', label: 'Icons', accelerator: 'CmdOrCtrl+2' },
  { mode: 'thumbnails', label: 'Thumbnails', accelerator: 'CmdOrCtrl+3' },
  { mode: 'gallery', label: 'Gallery', accelerator: 'CmdOrCtrl+4' },
  { mode: 'columns', label: 'Columns', accelerator: 'CmdOrCtrl+5' },
];

// Rebuilt whenever settings change, so disabled views and tab commands disappear from the menu.
function buildAppMenu({ settings, windows }) {
  const target = () => windows.getActiveMainWindow();
  const send = (channel, payload) => () => target()?.webContents.send(channel, payload);

  // Text fields need native clipboard behavior; the file list needs app-level file actions.
  const textAware = (role, channel) => ({
    click: async () => {
      const focused = BrowserWindow.getFocusedWindow();
      if (focused && !windows.isMainWindow(focused)) {
        focused.webContents[role]();
        return;
      }
      const win = target();
      if (!win) return;
      const isTyping = await win.webContents.executeJavaScript(
        "['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)",
      );
      if (isTyping) win.webContents[role]();
      else win.webContents.send(channel);
    },
  });

  // ⌘W closes a tab in explorer windows, but closes Settings/About windows directly.
  const closeTab = () => {
    const focused = BrowserWindow.getFocusedWindow();
    if (focused && !windows.isMainWindow(focused)) focused.close();
    else target()?.webContents.send('menu:close-tab');
  };

  const appMenu = {
    label: 'Folio',
    submenu: [
      { label: 'About Folio', click: () => windows.openAboutWindow() },
      { type: 'separator' },
      { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: () => windows.openSettingsWindow() },
      { label: 'Remote Access…', click: () => windows.openRemoteWindow() },
      ...(isMac
        ? [
            { type: 'separator' },
            { role: 'services' },
            { type: 'separator' },
            { role: 'hide', label: 'Hide Folio' },
            { role: 'hideOthers' },
            { role: 'unhide' },
          ]
        : []),
      { type: 'separator' },
      { role: 'quit', label: 'Quit Folio' },
    ],
  };

  const fileMenu = {
    label: 'File',
    submenu: [
      ...(settings.tabs ? [{ label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: send('menu:new-tab') }] : []),
      { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => windows.createMainWindow() },
      { label: 'New Folder', accelerator: 'Shift+CmdOrCtrl+N', click: send('menu:new-folder') },
      { type: 'separator' },
      { label: 'Get Info', accelerator: 'CmdOrCtrl+I', click: send('menu:toggle-info') },
      { label: 'Refresh', accelerator: 'CmdOrCtrl+R', click: send('menu:refresh') },
      { type: 'separator' },
      ...(settings.tabs
        ? [
            { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: closeTab },
            { label: 'Close Window', accelerator: 'Shift+CmdOrCtrl+W', role: 'close' },
          ]
        : [isMac ? { role: 'close' } : { role: 'quit' }]),
    ],
  };

  const editMenu = {
    label: 'Edit',
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { label: 'Cut', accelerator: 'CmdOrCtrl+X', ...textAware('cut', 'menu:cut') },
      { label: 'Copy', accelerator: 'CmdOrCtrl+C', ...textAware('copy', 'menu:copy') },
      { label: 'Paste', accelerator: 'CmdOrCtrl+V', ...textAware('paste', 'menu:paste') },
      { label: 'Select All', accelerator: 'CmdOrCtrl+A', ...textAware('selectAll', 'menu:select-all') },
      { type: 'separator' },
      { label: 'Find…', accelerator: 'CmdOrCtrl+F', click: send('menu:search') },
    ],
  };

  const viewMenu = {
    label: 'View',
    submenu: [
      ...VIEW_ITEMS.filter(({ mode }) => settings.views[mode]).map(({ mode, label, accelerator }) => ({
        label,
        accelerator,
        click: send('menu:view', mode),
      })),
      { type: 'separator' },
      { label: 'Toggle Hidden Files', accelerator: 'CmdOrCtrl+Shift+.', click: send('menu:toggle-hidden') },
      { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+Alt+S', click: send('menu:toggle-sidebar') },
      { type: 'separator' },
      { role: 'reload' },
      { role: 'forceReload' },
      { role: 'toggleDevTools' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
    ],
  };

  const goMenu = {
    label: 'Go',
    submenu: [
      { label: 'Back', accelerator: 'CmdOrCtrl+[', click: send('menu:back') },
      { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: send('menu:forward') },
      { label: 'Go to Folder…', accelerator: 'CmdOrCtrl+L', click: send('menu:focus-address') },
      { label: 'Enclosing Folder', accelerator: 'CmdOrCtrl+Up', click: send('menu:up') },
      { label: 'Home', accelerator: 'Shift+CmdOrCtrl+H', click: send('menu:home') },
    ],
  };

  const tabItems = settings.tabs
    ? [
        { label: 'Show Previous Tab', accelerator: 'Ctrl+Shift+Tab', click: send('menu:prev-tab') },
        { label: 'Show Next Tab', accelerator: 'Ctrl+Tab', click: send('menu:next-tab') },
        { type: 'separator' },
      ]
    : [];

  const windowMenu = {
    label: 'Window',
    role: 'window',
    submenu: [
      { role: 'minimize' },
      ...(isMac ? [{ role: 'zoom' }] : []),
      { type: 'separator' },
      ...tabItems,
      ...(isMac ? [{ role: 'front' }] : [{ role: 'close' }]),
    ],
  };

  return Menu.buildFromTemplate([appMenu, fileMenu, editMenu, viewMenu, goMenu, windowMenu]);
}

function openInTerminal(dirPath) {
  spawn('open', ['-a', 'Terminal', dirPath], { detached: true, stdio: 'ignore' }).unref();
}

const revealLabel = isMac ? 'Reveal in Finder' : 'Show in Folder';

// Sidebar groups manage their tree, while pinned paths retain navigation actions.
function sidebarItems(payload, { tabsEnabled }, send) {
  if (payload.itemType === 'root') {
    return [{ label: 'New Group', click: send('createRootGroup') }];
  }
  if (payload.itemType === 'group') {
    return [
      { label: 'New Group Inside', click: send('createChildGroup') },
      { label: 'Rename Group…', click: send('renameGroup') },
      { type: 'separator' },
      { label: 'Remove Group', click: send('removeNode') },
    ];
  }

  const [favPath] = payload.paths;
  return [
    { label: 'Open', click: send('open') },
    ...(tabsEnabled && payload.isDirectory ? [{ label: 'Open in New Tab', click: send('openInNewTab') }] : []),
    { type: 'separator' },
    { label: revealLabel, click: () => shell.showItemInFolder(favPath) },
    { label: 'Copy Path', click: () => clipboard.writeText(favPath) },
    ...(payload.itemType === 'favorite'
      ? [
          { type: 'separator' },
          { label: 'Remove from Favorites', click: send('removeNode') },
        ]
      : []),
  ];
}

// Items are built from the renderer's payload; every file action is sent back so the UI can refresh.
function buildContextMenu(sender, payload, { hasClipboard, tabsEnabled }) {
  const paths = payload.paths ?? [];
  const send = (action) => () => sender.send('context:action', { ...payload, action });
  if (payload.source === 'sidebar') return Menu.buildFromTemplate(sidebarItems(payload, { tabsEnabled }, send));

  const hasSelection = paths.length > 0;
  const single = paths.length === 1;
  const items = [];

  if (hasSelection) {
    items.push({ label: 'Open', click: send('open') });
    if (tabsEnabled && payload.openInTabPath) items.push({ label: 'Open in New Tab', click: send('openInNewTab') });
    items.push(
      { label: revealLabel, click: () => paths.forEach((p) => shell.showItemInFolder(p)) },
      { label: 'Get Info', click: send('info') },
      { type: 'separator' },
      { label: 'Cut', click: send('cut') },
      { label: 'Copy', click: send('copy') },
    );
  }

  items.push({ label: 'Paste', enabled: hasClipboard, click: send('paste') });

  // Tabs are the only destinations offered, so the submenus need at least two of them.
  const tabs = payload.tabs ?? [];
  if (hasSelection && tabs.length > 1) {
    const tabSubmenu = (action) =>
      tabs.map((tab) => ({
        label: tab.label,
        enabled: !tab.active,
        click: () => sender.send('context:action', { ...payload, action, tabId: tab.id }),
      }));
    items.push(
      { type: 'separator' },
      { label: 'Move to', submenu: tabSubmenu('moveToTab') },
      { label: 'Copy to', submenu: tabSubmenu('copyToTab') },
    );
  }

  if (hasSelection) {
    items.push(
      { type: 'separator' },
      { label: 'Duplicate', click: send('duplicate') },
      { label: 'Rename…', enabled: single, click: send('rename') },
      { label: 'Bulk Rename…', click: send('bulkRename') },
      { label: 'Move to Trash', click: send('trash') },
      { type: 'separator' },
      { label: single ? 'Copy Path' : 'Copy Paths', click: () => clipboard.writeText(paths.join('\n')) },
    );
  } else {
    items.push(
      { type: 'separator' },
      { label: 'New Folder', click: send('newFolder') },
      { label: 'Select All', click: send('selectAll') },
      { label: 'Bulk Rename…', click: send('bulkRename') },
      { label: 'Refresh', click: send('refresh') },
      { type: 'separator' },
      { label: 'Copy Folder Path', click: () => clipboard.writeText(payload.currentDir) },
    );
  }

  if (isMac) items.push({ label: 'Open in Terminal', click: () => openInTerminal(payload.pasteTarget) });

  return Menu.buildFromTemplate(items);
}

module.exports = { buildAppMenu, buildContextMenu };
