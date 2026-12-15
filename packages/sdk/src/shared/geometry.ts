import type { Bounds, Point } from '../types/core.js';

/** All coordinates use React Native layout points in the window coordinate space. */
export function isBounds(value: unknown): value is Bounds {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const b = value as Record<string, unknown>;
  return (
    ['x', 'y', 'width', 'height'].every(
      (key) => typeof b[key] === 'number' && Number.isFinite(b[key]),
    ) &&
    (b.width as number) > 0 &&
    (b.height as number) > 0
  );
}

export function clampPoint(
  point: Point,
  viewport: Bounds,
  size: { readonly width: number; readonly height: number },
): Point {
  if (!(isBounds(viewport) && Number.isFinite(size.width) && Number.isFinite(size.height))) {
    throw new RangeError('Invalid viewport or toolbar size');
  }
  const maxX = viewport.x + Math.max(0, viewport.width - Math.max(0, size.width));
  const maxY = viewport.y + Math.max(0, viewport.height - Math.max(0, size.height));
  return {
    x: Math.min(maxX, Math.max(viewport.x, point.x)),
    y: Math.min(maxY, Math.max(viewport.y, point.y)),
  };
}

export function containsPoint(bounds: Bounds, point: Point): boolean {
  return (
    isBounds(bounds) &&
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  );
}
