// Rectangles are { left, top, right, bottom } in the same coordinate space.
export const normalizeRect = (x1, y1, x2, y2) => ({
  left: Math.min(x1, x2),
  top: Math.min(y1, y2),
  right: Math.max(x1, x2),
  bottom: Math.max(y1, y2),
});

// Touching edges don't count as overlap, so a box that only grazes an item leaves it unselected.
export const rectsIntersect = (a, b) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
