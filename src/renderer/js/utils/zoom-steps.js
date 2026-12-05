export const createZoomSteps = (enabledViews, thumbSizes) => {
  const steps = [];
  if (enabledViews.includes('columns')) steps.push({ mode: 'columns' });
  if (enabledViews.includes('list')) steps.push({ mode: 'list' });
  if (enabledViews.includes('thumbnails')) {
    thumbSizes.forEach((size) => steps.push({ mode: 'thumbnails', size }));
  }
  if (enabledViews.includes('gallery')) steps.push({ mode: 'gallery' });
  if (steps.length === 0 && enabledViews.includes('icons')) steps.push({ mode: 'icons' });
  return steps;
};

export const nextZoomStep = (steps, currentMode, currentSize, direction) => {
  if (steps.length === 0 || direction === 0) return null;

  let index = steps.findIndex(
    (step) => step.mode === currentMode && (step.mode !== 'thumbnails' || step.size === currentSize),
  );

  if (currentMode === 'icons') {
    if (direction > 0) {
      index = steps.findIndex((step) => step.mode === 'thumbnails');
      if (index < 0) index = steps.findIndex((step) => step.mode === 'gallery');
      if (index < 0) index = steps.findIndex((step) => step.mode === 'list');
    } else {
      index = steps.findIndex((step) => step.mode === 'list');
      if (index < 0) index = steps.findIndex((step) => step.mode === 'columns');
      if (index < 0) index = steps.findIndex((step) => step.mode === 'thumbnails');
    }
    return index < 0 ? null : steps[index];
  }

  if (index < 0) return direction > 0 ? steps[0] : null;
  return steps[index + Math.sign(direction)] ?? null;
};
