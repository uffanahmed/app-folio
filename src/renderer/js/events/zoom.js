import { el } from '../dom.js';
import { state } from '../state.js';
import { THUMB_SIZES } from '../config.js';
import { enabledViews } from '../settings.js';
import { setZoomStep } from '../ui/view-options.js';
import { createZoomSteps, nextZoomStep } from '../utils/zoom-steps.js';

const PINCH_THRESHOLD = 70;
const ANIMATION_DURATION = 260;
let pinchDelta = 0;
let pinchResetTimer = null;
let animationTimer = null;

const zoom = (direction) => {
  const steps = createZoomSteps(enabledViews(), THUMB_SIZES);
  const next = nextZoomStep(steps, state.viewMode, state.thumbSize, direction);
  if (!next) return;

  el.browser.classList.remove('zooming');
  void el.browser.offsetWidth;
  el.browser.classList.add('zooming');
  setZoomStep(next);

  clearTimeout(animationTimer);
  animationTimer = setTimeout(() => el.browser.classList.remove('zooming'), ANIMATION_DURATION);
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
