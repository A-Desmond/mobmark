import type { Annotation } from '../types/core.js';

export function saveAnnotation(
  items: readonly Annotation[],
  annotation: Annotation,
): readonly Annotation[] {
  if (!annotation.feedback.trim()) {
    throw new Error('Feedback is required');
  }
  const index = items.findIndex((item) => item.id === annotation.id);
  const previous = items[index];
  const { screenshotRemoved, ...fields } = annotation;
  const removed =
    !annotation.screenshot &&
    (screenshotRemoved || previous?.screenshot || previous?.screenshotRemoved);
  const saved = {
    ...fields,
    feedback: annotation.feedback.trim(),
    ...(removed ? { screenshotRemoved: true } : {}),
  };
  if (index < 0) {
    return [...items, saved];
  }
  const next = items.slice();
  next[index] = saved;
  return next;
}

export function deleteAnnotation(items: readonly Annotation[], id: string): readonly Annotation[] {
  return items.filter((item) => item.id !== id);
}
