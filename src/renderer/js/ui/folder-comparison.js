import { api } from '../api.js';
import { state } from '../state.js';
import { load } from '../navigation.js';
import { refreshRightPane, rightPanePath } from './split-pane.js';
import { setStatus } from './status.js';

const LABELS = {
  left: 'Only on left', right: 'Only on right', changed: 'Size or modified date differs',
  conflict: 'File/folder conflict', unsupported: 'Symbolic link or special item skipped',
};

export const initFolderComparison = () => {
  const $ = (id) => document.getElementById(id);
  const dialog = $('comparison-dialog');
  const list = $('comparison-results');
  const status = $('comparison-status');
  const buttons = { left: $('compare-copy-right'), right: $('compare-copy-left') };
  let revision = 0;
  let busy = false;
  let selection = { left: new Set(), right: new Set() };
  let comparison = null;
  let options;

  const updateButtons = () => {
    for (const direction of ['left', 'right']) {
      buttons[direction].disabled = busy || !comparison || !selection[direction].size;
    }
  };

  const scan = async (left, right) => {
    busy = true;
    comparison = null;
    selection = { left: new Set(), right: new Set() };
    list.replaceChildren();
    $('comparison-roots').textContent = `Left: ${left} · Right: ${right}`;
    status.textContent = 'Comparing folders by file size and modification date…';
    updateButtons();
    try {
      const result = await api.compareFolders(left, right, options);
      if (token !== revision) return;
      comparison = result;
      status.textContent = result.rows.length
        ? `${result.rows.length} difference(s). Check missing files to preview a copy. Existing files are not replaced.`
        : 'No differences by size and modification date.';
      const rows = document.createDocumentFragment();
      for (const { relative, status: type, copyable } of result.rows) {
        const row = document.createElement('li');
        const label = document.createElement('label');
        if (copyable) {
          const check = document.createElement('input');
          check.type = 'checkbox';
          check.addEventListener('change', () => {
            if (check.checked) selection[type].add(relative);
            else selection[type].delete(relative);
            updateButtons();
          });
          label.append(check);
        }
        label.append(`${relative} — ${LABELS[type]}`);
        row.append(label);
        rows.append(row);
      }
      list.append(rows);
    } catch (error) {
      if (token === revision) status.textContent = `Comparison failed: ${error.message}`;
    } finally {
      if (token === revision) {
        busy = false;
        updateButtons();
      }
    }
  };

  $('compare-folders').addEventListener('click', async () => {
    const left = state.path;
    try {
      const right = rightPanePath() ?? await api.pickFolder();
      if (!right || dialog.open) return;
      options = { showHidden: state.showHidden };
      dialog.showModal();
      await scan(left, right);
    } catch (error) {
      setStatus(`Could not compare folders: ${error.message}`, true);
    }
  });
  dialog.addEventListener('close', () => { revision += 1; });

  for (const direction of ['left', 'right']) {
    buttons[direction].addEventListener('click', async () => {
      if (!comparison || busy) return;
      const selected = [...selection[direction]];
      if (!selected.length) return;
      const { left, right } = comparison;
      const destination = direction === 'left' ? right : left;
      if (!window.confirm(`Copy ${selected.length} checked file(s) to "${destination}"? Existing files will not be overwritten.`)) return;
      const token = ++revision;
      busy = true;
      updateButtons();
      status.textContent = 'Copy queued. See Operations for progress.';
      dialog.close();
      try {
        const result = await api.copyComparisonFiles(left, right, direction, selected, options);
        if (!state.search) await load(state.path);
        await refreshRightPane();
        const text = `Copied ${result.count} of ${selected.length} checked file(s).`;
        setStatus(result.errors.length ? `${text} ${result.errors[0].message}` : text, result.errors.length > 0);
      } catch (error) {
        setStatus(`Could not copy comparison files: ${error.message}`, true);
      }
    });
  }
};
