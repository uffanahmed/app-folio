# Folio: Best File Explorer for macOS

Folio is a fast, modern, and feature-packed file explorer for macOS, built with Electron. It brings list, icon, thumbnail, gallery, and column views, tabs, quick video preview, Quick Look, drag-box selection, and fully configurable keyboard shortcuts to a Finder alternative you can read, change, and make your own.

ADD_HERE_ANIMATION_FOR_QUICK_VIDEO_SCRUB_PREVIEW

## Table of Contents

- [Features](#features)
- [Screenshots and Demos](#screenshots-and-demos)
- [Requirements](#requirements)
- [Getting Started](#getting-started)
- [Using Folio](#using-folio)
- [Settings](#settings)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Project Structure](#project-structure)
- [Development](#development)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [Author](#author)
- [License](#license)
- [Keywords](#keywords)

## Features

### Views

- **List view** with resizable, reorderable, and persistent columns (name, date modified, date created, size, kind).
- **Column reset** to restore the default columns: Name, Date Modified, Date Created, Size, Kind.
- **Icon view** and **thumbnail view** with adjustable thumbnail size.
- **Gallery view** for browsing photos and videos.
- **Column view** (Miller columns) that opens folders in a new column to the right.
- **Default view** per app, or **last used view** per session.
- **Photo and video folders**: when more than 80% of a folder's files are pictures or videos, the folder opens in a media view you choose.
- **Folder media mosaic**: folder icons show a random mosaic of the pictures and videos inside.

### Quick Preview and Quick Look

- **Quick video preview** with two modes:
  - **Play on hover**: the 10 cached frames play one after another while the pointer is over the thumbnail, without sound.
  - **Scrub with pointer**: move the pointer left to right over a thumbnail to step through the video from 0% to 100%. A vertical scrub line shows the current position.
- **Quick Look** with the Space key for previewing files with the native macOS previewer.
- Video previews are off by default and flagged in Settings because they use more CPU while active.

### Tabs and Navigation

- **Tabs** with optional **tab path** display under each tab name. Long paths truncate at the beginning, so the end of the path stays visible (for example `…med/Downloads`).
- **Move to tab** and **Copy to tab** submenus in the right-click menu when several tabs are open.
- **Breadcrumb address bar** with folder menus for quick jumps.
- **Sidebar** with Favorites, Recents, Shared, and Locations.
- **Smart Folders**: choose **Save Search** in the search bar to keep the current folder and filters. Select a Smart Folder in the sidebar to rerun it against current files, or use its remove button to delete just the saved search.
- **Split View**: open an independent right-hand file pane from the footer. Its tabs, back/forward history, folder picker and selection are separate from the main pane. Use either send button or **⌘⇧←/→** to copy or move the selected files between panes.
- **File Operations**: copy, move, paste and duplicate run in a single queue. The footer opens a progress and error log, with cancellation between items. During the current session, undo can move unchanged copied regular files to Trash or restore unchanged same-volume moved regular files if the original name is free. Folder transfers, cross-volume moves and native Trash actions aren't undoable here.
- **Folder Comparison**: compare the two pane folders, or choose a second folder with the picker. The diff uses file size and modification date, not byte-by-byte content. Review differences and check missing files to copy into matching subfolders without overwriting existing files. Missing folders are reported as a whole; symbolic links aren't followed.
- **Bulk Rename**: right-click selected items (or empty folder space for visible contents), then choose **Bulk Rename**. Filter files and folders (optionally including subfolders) and combine text, regex, case, removal, insertion, parent-folder, date, numbering, character translation and extension rules. An optional final JavaScript function body receives `name`, `entry` and zero-based `index` and must return the complete filename; it runs in an isolated QuickJS runtime without file or network access, with memory and time limits. Applying uses the exact names shown in the preview. Optionally change Unix permissions, access and modification timestamps, macOS Finder visibility and lock flags, or creation dates (the latter requires Apple's `SetFile` developer tool); symbolic links are excluded from metadata changes. Files and whole folders can be copied or moved to another folder; folder moves require the same volume, selected folders cannot overlap selected descendants, and symbolic links cannot be transferred as individual items. Folder copies include their contents as they exist when copied, without following symbolic links; incomplete copies are retained and reported. Existing destination items are not intentionally replaced. Review the live before/after list and resolve conflicts before applying. Items are processed sequentially; failures are reported without stopping the remaining items. Recursive in-place operations use the displayed snapshot and rename children before parent folders.
- **Middle-click** a folder to open it in a new tab.
- **Full keyboard navigation**: go up with Backspace, open with Enter or Cmd+Down.

### File Operations

- **Create folder**, **copy**, **cut**, **paste**, **delete**, and **duplicate** from the header or the context menu.
- **Move to** and **copy to** for files and folders across tabs.
- **Drag and drop** files and folders within the app.

### Selection

- **Drag-box selection** in every view. Drag on empty space to select every item the box touches. Cmd or Shift while dragging adds to the existing selection.
- **Cmd/Ctrl-click** and **Shift-click** for multiple selection.
- **Selection using checkbox** (optional): show a checkbox on each item in list, icon, and thumbnail views for selecting several items without modifier keys.

### Sorting and Grouping

- Sort by name, date modified, date created, size, or kind, in ascending or descending order.
- Group by kind, date, size, or none, with a group order option.
- Remember sort and group **per folder**, or use one default for all folders.

### Search

- Search across folders from the search box.

### Customization

- **Color scheme** and **density** options.
- **Icon sets**: modern file icon collections, with more available.
- **Fully configurable keyboard shortcuts** with a settings page to rebind any action.
- **Toolbar** buttons you can show or hide.
- **Settings are saved locally** and survive restarts.

### Performance

- Media thumbnails load lazily, and folder mosaics are cached for a short time to keep folders fast to open.
- Generated image thumbnails, 10 video frames (from start to end) and folder mosaic composites are saved to a preview cache in the app data folder, so folders with many pictures and videos scroll smoothly. Stale previews are rebuilt automatically when a file changes. While a preview is still being generated, a small spinner shows over its icon or mosaic cell; files are processed one at a time, so large folders fill in gradually.
- Clear the cache from Settings → Performance. Pick a range (last 1 hour, 5 hours, 1 day, 1 week, or everything) and click Clear cache. Ranges remove the previews that were created within that time window.

## Screenshots and Demos

ADD_HERE_ANIMATION_FOR_FILE_MODE_CHANGE

ADD_HERE_ANIMATION_FOR_DRAG_BOX_SELECTION

ADD_HERE_ANIMATION_FOR_TAB_MOVE_AND_COPY

ADD_HERE_ANIMATION_FOR_FOLDER_MEDIA_MOSAIC

ADD_HERE_ANIMATION_FOR_SETTINGS

## Requirements

- **macOS** (Folio is built and tested for macOS; Electron builds for other platforms may need adjustments).
- **Node.js** (a current LTS release) and **npm** or **yarn**.

## Getting Started

Clone the repository and install dependencies:

```bash
git clone https://github.com/uffanahmed/app-folio.git
cd app-folio
npm install
```

Start Folio:

```bash
npm start
```

Start in development mode with developer tools:

```bash
npm run dev
```

Run the test suite:

```bash
npm test
```

## Using Folio

1. Launch Folio with `npm start`.
2. Use the sidebar to jump to Favorites, Recents, or Locations, or type a path in the address bar.
3. Switch views from the toolbar: list, icons, thumbnails, gallery, or columns.
4. Middle-click a folder to open it in a new tab. Right-click and choose **Move to** or **Copy to** to send items to another tab.
5. Press **Space** on a file for Quick Look.
6. Turn on **Quick video preview** in Settings to preview videos from thumbnails.

## Settings

Open Settings from the app menu. The main sections are:

| Section | What it controls |
| --- | --- |
| Appearance | Color scheme and density |
| Icons | Icon set |
| Views | Toolbar views, default and last used view, sorting and grouping, media folders, selection checkboxes, folder mosaic, hidden file style, quick video preview |
| Toolbar | Header buttons |
| Tabs | Tab bar and tab path display |
| Performance | Preview cache size, clear by range (1 hour to everything) |
| Keyboard | Rebind keyboard shortcuts |

## Keyboard Shortcuts

Defaults. Every shortcut can be changed in Settings → Keyboard. `Mod` is Cmd on macOS.

| Action | Shortcut |
| --- | --- |
| Enclosing folder (go up) | Backspace |
| Open selected item | Enter, Mod+ArrowDown |
| Quick Look preview | Space |
| Rename | F2, Mod+Enter |
| Move to Trash | Mod+Backspace |
| Duplicate | Mod+D |
| Clear selection | Escape |
| Next tab | Mod+Shift+] |
| Previous tab | Mod+Shift+[ |

## Project Structure

```text
app-folio/
├── src/
│   ├── main/                 Electron main process (CommonJS)
│   │   ├── main.js           App entry point and windows
│   │   ├── ipc.js            IPC handlers for files, settings, and menus
│   │   ├── file-service.js   File system operations
│   │   ├── folder-mosaic.js  Media sampling for folder mosaics
│   │   ├── search-service.js Search across folders
│   │   ├── settings-store.js Settings persistence and validation
│   │   └── media-protocol.js Local media URLs for previews
│   ├── preload/              Secure bridge between main and renderer
│   └── renderer/             UI (ES modules)
│       ├── js/views/         List, icons, thumbnails, gallery, columns, previews
│       ├── js/events/        Keyboard, mouse, drag and drop, marquee selection
│       ├── js/settings/      Settings page
│       └── js/utils/         Sorting, formatting, geometry, media helpers
├── resources/                App resources and icon sets
└── test/                     Node test runner tests
```

## Development

- The **main process** is CommonJS. The **renderer** uses ES modules.
- Settings are validated in `src/main/settings-store.js`. Add new settings there first, then bind them in `src/renderer/js/settings/settings-page.js`.
- Keep UI changes in `src/renderer/js/views/` and styles in `src/renderer/styles.css`.
- Run `npm test` before opening a pull request.

## Troubleshooting

- **Video previews are slow or use much CPU**: turn off Quick video preview, or use the thumbnail view for large folders.
- **Folder mosaic is not showing**: the folder must have more than 80% pictures or videos, and the setting must be on.
- **Previews look outdated or take space on disk**: open Settings → Performance and click Clear cache.
- **Keyboard shortcut does not work**: check for a conflict in Settings → Keyboard.

## Contributing

Contributions are welcome. You can fix bugs, add features, improve documentation, or suggest ideas.

1. Fork the repository.
2. Create a branch: `git checkout -b feat/my-feature`.
3. Make your change and run `npm test`.
4. Commit with a short prefix such as `feat:`, `fix:`, or `docs:`.
5. Open a pull request.

Open an issue at [github.com/uffanahmed/app-folio/issues](https://github.com/uffanahmed/app-folio/issues) for bugs or ideas.

## Author

**Uffan Ahmed**

- Email: [uffan.ahmed@gmail.com](mailto:uffan.ahmed@gmail.com)
- Website: [www.uffanahmed.com](https://www.uffanahmed.com)
- GitHub: [uffanahmed](https://github.com/uffanahmed)

Folio was designed and built by Uffan Ahmed. If Folio helps you, a star on GitHub and a credit to the author are appreciated.

## License

Folio is released under the **PolyForm Noncommercial License 1.0.0**. Anyone may use, copy, modify, clone, and share it without asking the author for approval, for any noncommercial purpose (personal, hobby, research, educational, charitable, or government use). Selling Folio or using it commercially is not permitted. Keep the required notice and license text in copies. See [LICENSE](LICENSE) for the full text.

Copyright (c) 2026 Uffan Ahmed (uffan.ahmed@gmail.com, [www.uffanahmed.com](https://www.uffanahmed.com)).

Copyright (c) 2026 Uffan Ahmed

## Keywords

macOS file explorer, best file explorer for Mac, Finder alternative, Mac file manager, Electron file manager, open source file explorer, Mac file browser, file manager for macOS, Finder replacement, list view, icon view, thumbnail view, gallery view, column view, Miller columns, tabs, tabbed file explorer, move to tab, copy to tab, tab path, quick video preview, video scrub preview, hover video preview, Quick Look, drag box selection, marquee selection, checkbox selection, folder preview, folder mosaic, media folder view, sort and group files, keyboard navigation, keyboard shortcuts, configurable shortcuts, duplicate files, copy paste files, file search, favorites sidebar, recents, breadcrumb navigation, icon sets, Electron app, Node.js, JavaScript file manager, Uffan Ahmed, Folio

