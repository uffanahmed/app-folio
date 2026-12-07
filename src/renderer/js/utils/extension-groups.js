// File types offered by the search panel's type filter. Add groups or extensions here.
export const EXTENSION_GROUPS = [
  {
    id: 'images',
    label: 'Images',
    extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp', 'tif', 'tiff', 'svg', 'avif', 'ico', 'icns', 'raw', 'cr2', 'nef', 'arw', 'dng', 'psd', 'ai', 'eps', 'sketch', 'fig', 'xcf'],
  },
  {
    id: 'video',
    label: 'Video',
    extensions: ['mp4', 'm4v', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'flv', 'mpg', 'mpeg', '3gp', 'ogv', 'mts', 'm2ts', 'vob', 'prproj', 'fcpbundle'],
  },
  {
    id: 'audio',
    label: 'Audio',
    extensions: ['mp3', 'wav', 'aac', 'm4a', 'flac', 'ogg', 'oga', 'opus', 'aiff', 'aif', 'wma', 'alac', 'mid', 'midi', 'amr', 'caf', 'logicx', 'band'],
  },
  {
    id: 'documents',
    label: 'Documents',
    extensions: ['pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'markdown', 'pages', 'tex', 'epub', 'mobi', 'azw3', 'wpd'],
  },
  {
    id: 'spreadsheets',
    label: 'Spreadsheets',
    extensions: ['xls', 'xlsx', 'xlsm', 'ods', 'csv', 'tsv', 'numbers'],
  },
  {
    id: 'presentations',
    label: 'Presentations',
    extensions: ['ppt', 'pptx', 'odp', 'key'],
  },
  {
    id: 'developer',
    label: 'Developer',
    extensions: [
      'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'json', 'html', 'htm', 'css', 'scss', 'sass', 'less', 'vue', 'svelte',
      'php', 'py', 'rb', 'java', 'kt', 'kts', 'swift', 'm', 'mm', 'c', 'h', 'cpp', 'hpp', 'cc', 'cs', 'go', 'rs',
      'dart', 'lua', 'pl', 'r', 'scala', 'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'sql', 'graphql', 'proto',
      'xml', 'yaml', 'yml', 'toml', 'ini', 'env', 'conf', 'lock', 'gradle', 'dockerfile', 'makefile', 'ipynb', 'wasm',
    ],
  },
  {
    id: 'archives',
    label: 'Archives',
    extensions: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'dmg', 'iso', 'pkg', 'jar', 'war', 'apk', 'ipa', 'deb', 'rpm'],
  },
  {
    id: 'fonts',
    label: 'Fonts',
    extensions: ['ttf', 'otf', 'woff', 'woff2', 'eot', 'ttc', 'dfont'],
  },
  {
    id: 'applications',
    label: 'Apps & executables',
    extensions: ['app', 'exe', 'msi', 'bin', 'command', 'run', 'appimage'],
  },
  {
    id: 'design3d',
    label: '3D & CAD',
    extensions: ['obj', 'fbx', 'stl', 'blend', 'dae', 'gltf', 'glb', 'usdz', '3ds', 'dwg', 'dxf', 'step', 'stp'],
  },
  {
    id: 'data',
    label: 'Data & databases',
    extensions: ['db', 'sqlite', 'sqlite3', 'mdb', 'accdb', 'parquet', 'avro', 'h5', 'hdf5', 'npy', 'pkl', 'log', 'bak'],
  },
];
