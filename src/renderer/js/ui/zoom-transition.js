const GRID_MODES = new Set(['icons', 'thumbnails']);
const ANIMATION_DURATION = 380;
const ANIMATION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

export const createItemKeyframes = (from, to, scaleSize = false) => {
  const deltaX = from.left - to.left;
  const deltaY = from.top - to.top;
  const scaleX = scaleSize ? from.width / Math.max(to.width, 1) : 1;
  const scaleY = scaleSize ? from.height / Math.max(to.height, 1) : 1;

  if (Math.abs(deltaX) < 0.5 && Math.abs(deltaY) < 0.5 && scaleX === 1 && scaleY === 1) {
    return null;
  }

  return [
    {
      transformOrigin: 'top left',
      transform: `translate(${deltaX}px, ${deltaY}px) scale(${scaleX}, ${scaleY})`,
    },
    {
      transformOrigin: 'top left',
      transform: 'translate(0, 0) scale(1, 1)',
    },
  ];
};

export const captureItemLayout = (container) => {
  const modeClass = [...container.classList].find((className) => className.startsWith('mode-'));
  const rects = new Map();
  container.querySelectorAll('.file-list li[data-path]').forEach((item) => {
    rects.set(item.dataset.path, item.getBoundingClientRect());
  });
  return { mode: modeClass?.slice('mode-'.length), rects };
};

export const animateZoomLayout = (container, previous, nextMode) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const scaleSize = GRID_MODES.has(previous.mode) && GRID_MODES.has(nextMode);
  container.querySelectorAll('.file-list li[data-path]').forEach((item) => {
    const from = previous.rects.get(item.dataset.path);
    if (!from) {
      item.animate(
        [
          { opacity: 0, transform: 'translateY(8px) scale(0.96)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' },
        ],
        { duration: ANIMATION_DURATION, easing: ANIMATION_EASING },
      );
      return;
    }

    const keyframes = createItemKeyframes(from, item.getBoundingClientRect(), scaleSize);
    if (keyframes) {
      item.animate(keyframes, { duration: ANIMATION_DURATION, easing: ANIMATION_EASING });
    }
  });

  const galleryStage = container.querySelector('#gallery-stage');
  if (nextMode === 'gallery' && previous.mode !== 'gallery' && galleryStage && !galleryStage.hidden) {
    galleryStage.animate(
      [
        { opacity: 0, transform: 'translateY(8px) scale(0.985)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' },
      ],
      { duration: ANIMATION_DURATION, easing: ANIMATION_EASING },
    );
  }
};
