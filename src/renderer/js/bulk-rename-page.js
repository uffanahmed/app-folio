import { api } from './api.js';
import { applyAppearance, loadColorSchemes } from './utils/color-schemes.js';

const form = document.getElementById('rules');
const rows = document.getElementById('preview-rows');
const counter = document.getElementById('counter');
const feedback = document.getElementById('feedback');
const apply = document.getElementById('apply');
const progress = document.getElementById('progress');
let generation = 0;
let running = false;
let completed = false;
let pending;

const message = (text, error = false) => {
  feedback.textContent = text;
  feedback.classList.toggle('error', error);
};

const getRules = () => Object.fromEntries([...form.elements]
  .filter((input) => input.name)
  .map((input) => [input.name, input.type === 'checkbox' ? input.checked : input.value]));

const render = (items) => {
  rows.replaceChildren(...items.map((item) => {
    const row = document.createElement('tr');
    row.className = item.error ? 'invalid' : item.after !== item.name || item.needsUpdate ? 'changed' : '';
    const before = document.createElement('td');
    before.textContent = item.name;
    before.title = item.path;
    const after = document.createElement('td');
    after.textContent = item.after;
    if (item.needsUpdate && !item.error) {
      const note = document.createElement('small');
      note.className = 'metadata-note';
      note.textContent = form.elements.destinationMode.value !== 'rename'
        ? `Destination: ${item.destination}` : 'Attributes or timestamps will also change';
      after.append(note);
    }
    if (item.error) {
      const error = document.createElement('small');
      error.textContent = item.error;
      after.append(error);
    }
    row.append(before, after);
    return row;
  }));
  const changed = items.filter((item) => item.name !== item.after || item.needsUpdate).length;
  const invalid = items.filter((item) => item.error).length;
  counter.textContent = `${items.length} items · ${changed} changes`;
  apply.disabled = running || completed || !changed || Boolean(invalid);
  message(invalid ? `${invalid} item(s) need attention before renaming.` : 'Preview updates as you edit.', Boolean(invalid));
};

const updatePreview = async () => {
  const request = ++generation;
  apply.disabled = true;
  try {
    const result = await api.previewBulkRename(getRules());
    if (request === generation && !running && !completed) render(result);
  } catch (error) {
    if (request === generation) message(`Cannot preview: ${error.message}`, true);
  }
};

const schedulePreview = () => {
  generation += 1;
  apply.disabled = true;
  clearTimeout(pending);
  pending = setTimeout(updatePreview, 100);
};
form.addEventListener('input', schedulePreview);
form.addEventListener('change', schedulePreview);
form.addEventListener('reset', () => setTimeout(schedulePreview, 0));
document.getElementById('cancel').addEventListener('click', () => window.close());
document.getElementById('destination-pick').addEventListener('click', async () => {
  try {
    const path = await api.pickFolder();
    if (path) {
      form.elements.destinationPath.value = path;
      schedulePreview();
    }
  } catch (error) {
    message(`Could not choose a destination: ${error.message}`, true);
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.close();
});
api.onBulkRenameProgress(({ done, total, count }) => {
  progress.max = total || 1;
  progress.value = done;
  message(`Processing ${done} of ${total} · ${count} completed`);
});
apply.addEventListener('click', async () => {
  if (running || completed || apply.disabled) return;
  running = true;
  generation += 1;
  clearTimeout(pending);
  apply.disabled = true;
  form.querySelectorAll('input, select, textarea, button').forEach((input) => { input.disabled = true; });
  document.getElementById('cancel').disabled = true;
  progress.hidden = false;
  message('Preparing changes…');
  try {
    const result = await api.runBulkRename(getRules());
    completed = true;
    message(result.errors.length
      ? `${result.count} processed; ${result.errors.length} issue(s): ${result.errors.map((error) => `${error.path}: ${error.message}`).join('; ')}`
      : `Finished. Processed ${result.count} item(s).`, result.errors.length > 0);
  } catch (error) {
    message(`Could not apply changes: ${error.message}`, true);
    running = false;
    form.querySelectorAll('input, select, textarea, button').forEach((input) => { input.disabled = false; });
  } finally {
    document.getElementById('cancel').disabled = false;
  }
});

const init = async () => {
  try {
    const [settings, colors] = await Promise.all([api.getSettings(), loadColorSchemes()]);
    applyAppearance(settings, colors.schemes);
    api.onSettingsChanged((next) => applyAppearance(next, colors.schemes));
    await api.bulkRenameEntries();
    await updatePreview();
  } catch (error) {
    message(`Could not load Bulk Rename: ${error.message}`, true);
  }
};
void init();
