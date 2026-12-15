import type { InspectionResult, Point } from '../types/core.js';

/** Inspect the center first; only sample corners when it cannot identify a source file. */
export async function inspectAreaPoints(
  inspect: (point: Point) => Promise<InspectionResult>,
  points: readonly Point[],
): Promise<PromiseSettledResult<InspectionResult>[]> {
  const center = points[0];
  if (!center) {
    return [];
  }
  const first = await Promise.allSettled([Promise.resolve().then(() => inspect(center))]);
  if (first[0]?.status === 'fulfilled' && first[0].value.ok && first[0].value.component.source) {
    return first;
  }
  const corners = await Promise.allSettled(
    points.slice(1).map((point) => Promise.resolve().then(() => inspect(point))),
  );
  return [...first, ...corners];
}
