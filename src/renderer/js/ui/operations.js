import { api } from '../api.js';
import { state } from '../state.js';
import { load } from '../navigation.js';
import { refreshRightPane } from './split-pane.js';
import { setStatus } from './status.js';

export const initOperations = () => {
  const launcher = document.getElementById('show-operations');
  const dialog = document.getElementById('operations-dialog');
  const list = document.getElementById('operation-jobs');
  let latest = new Map();
  let revision = 0;

  const render = (jobs) => {
    const active = jobs.filter((job) => ['queued', 'running', 'undo queued', 'undoing'].includes(job.status)).length;
    launcher.textContent = active ? `Operations (${active})` : 'Operations';
    const next = new Map(jobs.map((job) => [job.id, job.status]));
    if (jobs.some((job) => latest.get(job.id) === 'undoing' && job.status !== 'undoing')) {
      if (!state.search) void load(state.path);
      void refreshRightPane();
    } else if (jobs.some((job) => latest.get(job.id) === 'running' && job.status !== 'running' && job.count)) {
      void refreshRightPane();
    }
    latest = next;
    if (!dialog.open) return;
    const focused = document.activeElement?.dataset.operationAction;
    list.replaceChildren(...[...jobs].reverse().map((job) => {
      const row = document.createElement('li');
      const title = document.createElement('strong');
      title.textContent = job.label;
      const detail = document.createElement('p');
      detail.textContent = `${job.status} · ${job.done}/${job.total} processed · ${job.count} transferred`;
      row.append(title, detail);
      if (job.status === 'running') {
        const progress = document.createElement('progress');
        progress.max = job.total;
        progress.value = job.done;
        progress.setAttribute('aria-label', job.label);
        row.append(progress);
      }
      const errors = [...job.errors, ...job.undoErrors];
      if (errors.length) {
        const errorList = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = `${errors.length} issue(s)`;
        errorList.append(summary);
        for (const error of errors) {
          const item = document.createElement('p');
          item.textContent = `${error.path}: ${error.message}`;
          errorList.append(item);
        }
        row.append(errorList);
      }
      const canStop = job.canCancel;
      if (canStop || job.canUndo) {
        const button = document.createElement('button');
        button.textContent = canStop ? 'Stop after current item' : 'Undo eligible files';
        button.dataset.operationAction = `${job.id}:${canStop}`;
        button.addEventListener('click', async () => {
          try {
            if (canStop) await api.cancelOperation(job.id);
            else await api.undoOperation(job.id);
          } catch (error) {
            setStatus(`Operation failed: ${error.message}`, true);
            const failure = document.createElement('p');
            failure.setAttribute('role', 'alert');
            failure.textContent = error.message;
            row.append(failure);
          }
        });
        row.append(button);
      }
      return row;
    }));
    if (!jobs.length) {
      const empty = document.createElement('li');
      empty.textContent = 'No operations in this session.';
      list.append(empty);
    }
    if (focused) [...list.querySelectorAll('button')].find((button) => button.dataset.operationAction === focused)
      ?.focus({ preventScroll: true });
  };

  api.onOperationsChanged((jobs) => {
    revision += 1;
    render(jobs);
  });
  launcher.addEventListener('click', async () => {
    dialog.showModal();
    const started = revision;
    try {
      const jobs = await api.listOperations();
      if (started === revision) render(jobs);
    } catch (error) {
      list.textContent = `Could not load operations: ${error.message}`;
    }
  });
};
