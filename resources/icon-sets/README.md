# Icon sets

Folio loads icon sets from two manifests:

- Bundled: `resources/icon-sets/icon-sets.json` (this folder)
- User: `~/Library/Application Support/Folio/icon-sets/icon-sets.json` (Settings → Icons → Open Icon Sets Folder)

Each manifest is an array of sets:

```json
[
  {
    "label": "My Icons",
    "isDefault": false,
    "directory": "my-icons",
    "icons": [
      { "folder": "folder.png", "file": "file.png" },
      { "png": "image.png", "js": "javascript.ico", "folder:Downloads": "downloads.png" }
    ]
  }
]
```

- `label` is required and is shown in Settings.
- `directory` is optional; icon paths are resolved relative to it (or to the manifest folder).
- `icons` is an object or an array of objects (merged in order). Keys are case-insensitive:
  - `folder` and `file`: generic icons.
  - A file extension such as `png` or `.js`.
  - `folder:<Name>` for a specific folder name, for example `folder:Downloads`.
- Supported image formats: PNG, ICO, SVG, JPG, GIF, WebP and AVIF. Missing files are skipped.
- `isDefault` marks the fallback set (bundled sets win). Types the selected set does not define use its
  generic `folder`/`file` icon, then the default set's.

After editing a manifest, click **Reload** in Settings → Icons.
