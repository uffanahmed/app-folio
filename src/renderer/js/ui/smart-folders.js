import { on } from '../events/bus.js';
import { readSmartFolders, writeSmartFolders } from '../utils/smart-folders.js';
import { askForName } from './name-dialog.js';
import { setStatus } from './status.js';
import { svg } from './icons.js';

export const initSmartFolders = ({ open, getActiveId, getDefinition }) => {
  const section = document.getElementById('smart-folders');
  const list = document.getElementById('smart-folder-list');
  let folders = [];

  const syncActive = () => {
    const activeId = getActiveId();
    list.querySelectorAll('button[data-smart-folder]').forEach((button) => {
      button.setAttribute('aria-current', String(button.dataset.smartFolder === activeId));
    });
  };

  const update = (operation) => {
    try {
      const next = operation(readSmartFolders());
      writeSmartFolders(next);
      folders = next;
      render();
      return true;
    } catch (error) {
      setStatus(`Could not update Smart Folders: ${error.message}`, true);
      return false;
    }
  };

  const render = () => {
    section.hidden = folders.length === 0;
    list.replaceChildren(...folders.map((folder) => {
      const item = document.createElement('li');
      const launch = document.createElement('button');
      launch.type = 'button';
      launch.className = 'smart-folder-open';
      launch.dataset.smartFolder = folder.id;
      launch.title = folder.root;
      const icon = document.createElement('span');
      icon.className = 'side-icon';
      icon.innerHTML = svg('search');
      const label = document.createElement('span');
      label.className = 'side-label';
      label.textContent = folder.name;
      launch.append(icon, label);
      launch.addEventListener('click', async () => {
        try {
          await open(folder);
        } catch (error) {
          setStatus(`Could not open "${folder.name}": ${error.message}`, true);
        }
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'side-eject';
      remove.title = `Remove "${folder.name}"`;
      remove.setAttribute('aria-label', remove.title);
      remove.innerHTML = svg('close');
      remove.addEventListener('click', () => {
        if (!window.confirm(`Remove "${folder.name}"? No files will be deleted.`)) return;
        if (update((items) => items.filter((item) => item.id !== folder.id))) {
          setStatus(`Removed Smart Folder "${folder.name}".`);
        }
      });
      item.append(launch, remove);
      return item;
    }));
    syncActive();
  };

  document.getElementById('search-save').addEventListener('click', async () => {
    const definition = getDefinition();
    if (!definition) {
      setStatus('Choose a folder and enter search criteria before saving.', true);
      return;
    }
    const value = await askForName({
      title: 'Save Search',
      label: 'Smart Folder name',
      value: definition.options.query.trim() || definition.options.extensions.join(', '),
      confirmLabel: 'Save',
    });
    if (value === null) return;
    const name = value.trim();
    if (!name) {
      setStatus('Enter a name for the Smart Folder.', true);
      return;
    }
    if (update((items) => [...items, { ...definition, id: crypto.randomUUID(), name }])) {
      setStatus(`Saved Smart Folder "${name}".`);
    }
  });

  try {
    folders = readSmartFolders();
    render();
  } catch (error) {
    setStatus(`Could not load Smart Folders: ${error.message}`, true);
  }
  on('list-rendered', syncActive);
};
