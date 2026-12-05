import { el } from '../dom.js';
import { state } from '../state.js';
import { THUMB_SIZES } from '../config.js';
import { enabledViews } from '../settings.js';
import { once } from './bus.js';
import { setZoomStep } from '../ui/view-options.js';
import { animateZoomLayout, captureItemLayout } from '../ui/zoom-transition.js';
import { createZoomSteps, nextZoomStep } from '../utils/zoom-steps.js';

const PINCH_THRESHOLD = 70;
let pinchDelta = 0;
let pinchResetTimer = null;
let cancelPendingColumnTransition = null;

const zoom = (direction) => {
  cancelPendingColumnTransition?.();
  cancelPendingColumnTransition = null;
  const steps = createZoomSteps(enabledViews(), THUMB_SIZES);
  const next = nextZoomStep(steps, state.viewMode, state.thumbSize, direction);
  if (!next) return;

  const previousLayout = captureItemLayout(el.browser);
  if (next.mode === 'columns') {
    cancelPendingColumnTransition = once('columns-layout-ready', () => {
      cancelPendingColumnTransition = null;
      if (state.viewMode === next.mode) animateZoomLayout(el.browser, previousLayout, next.mode);
    });
  }
  setZoomStep(next);
  if (next.mode !== 'columns') animateZoomLayout(el.browser, previousLayout, next.mode);
};

const onWheel = (event) => {
  // Chromium reports macOS trackpad pinches as Ctrl+wheel events.
  if (!event.ctrlKey) return;
  event.preventDefault();
  pinchDelta += event.deltaY;
  clearTimeout(pinchResetTimer);
  pinchResetTimer = setTimeout(() => {
    pinchDelta = 0;
  }, 160);

  if (Math.abs(pinchDelta) < PINCH_THRESHOLD) return;
  const direction = pinchDelta < 0 ? 1 : -1;
  pinchDelta = 0;
  zoom(direction);
};

export const initZoom = () => {
  el.browser.addEventListener('wheel', onWheel, { passive: false });
};
