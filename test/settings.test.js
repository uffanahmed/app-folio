const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DEFAULT_SETTINGS, sanitizeSettings, mergeSettings, createSettingsStore } = require('../src/main/settings-store');
const { loadIconSets } = require('../src/main/icon-sets');

test('sanitizeSettings drops invalid values and keeps at least one view', () => {
  const result = sanitizeSettings({
    theme: 'neon',
    density: 'super-compact',
    folderViewBehavior: 'sometimes',
    views: { list: false, icons: false, thumbnails: false, gallery: false, columns: false },
    toolbar: { copy: 'yes', info: true },
    tabs: 1,
  });
  assert.equal(result.theme, DEFAULT_SETTINGS.theme);
  assert.equal(result.views.list, true);
  assert.equal(result.toolbar.copy, DEFAULT_SETTINGS.toolbar.copy);
  assert.equal(result.toolbar.info, true);
  assert.equal(result.tabs, DEFAULT_SETTINGS.tabs);
  assert.equal(result.density, DEFAULT_SETTINGS.density);
  assert.equal(result.folderViewBehavior, DEFAULT_SETTINGS.folderViewBehavior);
});

test('mergeSettings patches nested groups without losing siblings', () => {
  const merged = mergeSettings(sanitizeSettings(), {
    views: { gallery: false },
    toolbar: { trash: true },
    defaultView: { mode: 'thumbnails', thumbSize: 192 },
    folderViewBehavior: 'default',
    density: 'compact',
    colorScheme: 'ocean',
    theme: 'dark',
  });
  assert.equal(merged.theme, 'dark');
  assert.equal(merged.density, 'compact');
  assert.equal(merged.colorScheme, 'ocean');
  assert.equal(merged.folderViewBehavior, 'default');
  assert.equal(merged.views.gallery, false);
  assert.equal(merged.views.list, true);
  assert.equal(merged.toolbar.trash, true);
  assert.equal(merged.toolbar.refresh, DEFAULT_SETTINGS.toolbar.refresh);
  assert.deepEqual(merged.defaultView, { mode: 'thumbnails', thumbSize: 192 });
  assert.equal(mergeSettings(merged, { defaultView: { thumbSize: 64 } }).defaultView.mode, 'thumbnails');
});

test('video preview falls back to a valid mode and merges without dropping its mode', () => {
  assert.equal(sanitizeSettings({ videoPreview: { enabled: true, mode: 'loud' } }).videoPreview.mode, 'hover');
  const merged = mergeSettings(sanitizeSettings({ videoPreview: { enabled: true, mode: 'scrub' } }), {
    videoPreview: { enabled: false },
  });
  assert.deepEqual(merged.videoPreview, { enabled: false, mode: 'scrub' });
});

test('keyboard bindings keep valid overrides and null resets an action to defaults', () => {
  const sanitized = sanitizeSettings({
    keyboard: { bindings: { goUp: ['Mod+ArrowUp', 42], 'bad-name': ['Enter'], trash: 'Delete' } },
  });
  assert.deepEqual(sanitized.keyboard.bindings, { goUp: ['Mod+ArrowUp'] });

  const withOverride = mergeSettings(sanitized, { keyboard: { bindings: { rename: ['F2'] } } });
  assert.deepEqual(withOverride.keyboard.bindings, { goUp: ['Mod+ArrowUp'], rename: ['F2'] });

  const reset = mergeSettings(withOverride, { keyboard: { bindings: { goUp: null } } });
  assert.deepEqual(reset.keyboard.bindings, { rename: ['F2'] });
});

test('default view falls back to the first enabled mode and a valid thumbnail size', () => {
  const result = sanitizeSettings({
    views: { list: false, icons: true, thumbnails: true, gallery: true, columns: true },
    defaultView: { mode: 'list', thumbSize: 999 },
  });
  assert.deepEqual(result.defaultView, { mode: 'icons', thumbSize: 128 });
});

test('settings store persists updates and survives a corrupt file', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'folio-settings-'));
  try {
    const file = path.join(dir, 'settings.json');
    const store = createSettingsStore(file);
    store.load();
    await store.update({ tabs: true });
    assert.equal(createSettingsStore(file).load().tabs, true);

    await fs.writeFile(file, '{not json');
    assert.deepEqual(createSettingsStore(file).load(), sanitizeSettings());
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('loadIconSets resolves array icons, skips missing files and marks one default', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'folio-icons-'));
  try {
    const bundled = path.join(dir, 'bundled');
    const user = path.join(dir, 'user');
    await fs.mkdir(path.join(bundled, 'a'), { recursive: true });
    await fs.mkdir(path.join(user, 'b'), { recursive: true });
    await fs.writeFile(path.join(bundled, 'a', 'folder.svg'), '<svg/>');
    await fs.writeFile(path.join(user, 'b', 'js.ico'), 'ico');
    await fs.writeFile(
      path.join(bundled, 'icon-sets.json'),
      JSON.stringify([{ label: 'Base', isDefault: true, directory: 'a', icons: { folder: 'folder.svg', file: 'gone.svg' } }]),
    );
    await fs.writeFile(
      path.join(user, 'icon-sets.json'),
      JSON.stringify([
        { label: 'Mine', isDefault: true, directory: 'b', icons: [{ '.JS': 'js.ico' }, { txt: 'notes.txt' }] },
        { icons: {} },
      ]),
    );

    const { sets, errors } = await loadIconSets({ bundledDir: bundled, userDir: user });
    assert.deepEqual(
      sets.map((s) => [s.id, s.isDefault]),
      [
        ['bundled:base', true],
        ['user:mine', false],
      ],
    );
    assert.deepEqual(sets[0].icons, { folder: path.join(bundled, 'a', 'folder.svg') });
    assert.deepEqual(sets[0].missing, ['gone.svg']);
    assert.deepEqual(sets[1].icons, { js: path.join(user, 'b', 'js.ico') });
    assert.equal(errors.length, 1);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('bundled icon-sets manifest loads with every referenced file present', async () => {
  const { sets, errors } = await loadIconSets({ bundledDir: path.join(__dirname, '..', 'resources', 'icon-sets') });
  assert.deepEqual(errors, []);
  assert.ok(sets.length >= 3);
  assert.equal(sets.filter((s) => s.isDefault).length, 1);
  sets.forEach((s) => assert.deepEqual(s.missing, [], `${s.label} has missing icons`));
});

test('sanitizeSettings keeps selection and folder mosaic flags boolean', () => {
  const result = sanitizeSettings({ selectionCheckbox: 'yes', folderMosaic: true });
  assert.equal(result.selectionCheckbox, false);
  assert.equal(result.folderMosaic, true);
});
