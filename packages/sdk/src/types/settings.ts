import type { OutputFormat } from './export.js';

export type AnnotationColor = typeof import('../state/settings.js').annotationColors[number];

export interface AnnotationSettings {
  readonly clearAfterCopyOrSend: boolean;
  readonly color: AnnotationColor;
  readonly outputFormat: OutputFormat;
}
