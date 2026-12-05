// Electron does not implement window.prompt(), so names are collected with a native <dialog>.
export const askForName = ({ title, label, value = '', confirmLabel = 'OK' }) =>
  new Promise((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'name-dialog';

    const form = document.createElement('form');
    form.method = 'dialog';

    const heading = document.createElement('h2');
    heading.textContent = title;

    const field = document.createElement('label');
    field.textContent = label;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = value;
    input.spellcheck = false;
    input.autocomplete = 'off';
    field.append(input);

    const actions = document.createElement('div');
    actions.className = 'name-dialog-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    const confirm = document.createElement('button');
    confirm.type = 'submit';
    confirm.className = 'primary';
    confirm.textContent = confirmLabel;
    actions.append(cancel, confirm);

    form.append(heading, field, actions);
    dialog.append(form);

    let result = null;
    form.addEventListener('submit', () => {
      result = input.value;
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });

    document.body.append(dialog);
    dialog.showModal();
    input.select();
  });
