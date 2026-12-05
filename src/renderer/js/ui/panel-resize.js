import { el } from '../dom.js';
import { STORAGE_KEYS } from '../config.js';
import { clampPanelWidth } from '../utils/panel-width.js';

const SIDEBAR = { key: STORAGE_KEYS.sidebarWidth, initial: 224, min: 176, max: 360 };
const INFO_PANEL = { key: STORAGE_KEYS.infoPanelWidth, initial: 300, min: 240, max: 440 };

const readWidth = ({ key, initial, min, max }) => {
  const stored = Number(localStorage.getItem(key));
  return clampPanelWidth(Number.isFinite(stored) && stored > 0 ? stored : initial, min, max);
};

const setWidth = (panel, config, width) => {
  const bounded = clampPanelWidth(width, config.min, config.max);
  panel.style.setProperty('width', `${bounded}px`);
  return bounded;
};

const updateAria = (handle, config, width) => {
  handle.setAttribute('aria-valuemin', String(config.min));
  handle.setAttribute('aria-valuemax', String(config.max));
  handle.setAttribute('aria-valuenow', String(width));
  handle.setAttribute('aria-valuetext', `${width} pixels`);
};

const syncHandles = () => {
  el.sidebarResizer.hidden = el.sidebar.classList.contains('collapsed');
  el.infoResizer.hidden = el.infoPanel.hidden;
};

const installResizer = ({ handle, panel, config, direction }) => {
  let width = readWidth(config);
  width = setWidth(panel, config, width);
  updateAria(handle, config, width);

  let drag = null;
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    drag = { pointerId: event.pointerId, x: event.clientX, width };
    handle.setPointerCapture(event.pointerId);
    document.documentElement.classList.add('is-resizing-panels');
  });

  handle.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const delta = event.clientX - drag.x;
    width = setWidth(panel, config, drag.width + delta * direction);
    updateAria(handle, config, width);
  });

  const endDrag = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    localStorage.setItem(config.key, String(width));
    drag = null;
    document.documentElement.classList.remove('is-resizing-panels');
  };
  handle.addEventListener('pointerup', endDrag);
  handle.addEventListener('pointercancel', endDrag);
  handle.addEventListener('lostpointercapture', endDrag);

  handle.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 32 : 12;
    let next;
    if (event.key === 'Home') next = config.min;
    else if (event.key === 'End') next = config.max;
    else if (event.key === 'ArrowLeft') next = width - step * direction;
    else if (event.key === 'ArrowRight') next = width + step * direction;
    else return;

    event.preventDefault();
    width = setWidth(panel, config, next);
    updateAria(handle, config, width);
    localStorage.setItem(config.key, String(width));
  });
};

export const syncPanelResizers = () => syncHandles();

export const initPanelResizers = () => {
  installResizer({
    handle: el.sidebarResizer,
    panel: el.sidebar,
    config: SIDEBAR,
    direction: 1,
  });
  installResizer({
    handle: el.infoResizer,
    panel: el.infoPanel,
    config: INFO_PANEL,
    direction: -1,
  });
  syncHandles();
};
