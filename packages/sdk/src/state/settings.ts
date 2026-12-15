import type { OutputFormat } from '../types/export.js';
import type { AnnotationSettings } from '../types/settings.js';

export const annotationColors = [
  '#1677ff',
  '#e53935',
  '#2e9d50',
  '#f59e0b',
  '#8b5cf6',
  '#d946ef',
] as const;

export const defaultAnnotationSettings: AnnotationSettings = {
  color: '#1677ff',
  clearAfterCopyOrSend: false,
  outputFormat: 'detailed',
};

/** Accept old or partial persisted settings without trusting arbitrary color strings. */
export function normalizeAnnotationSettings(value: unknown): AnnotationSettings {
  if (!value || typeof value !== 'object') {
    return defaultAnnotationSettings;
  }
  const input = value as Record<string, unknown>;
  const color =
    annotationColors.find((entry) => entry === input.color) ??
    annotationColors.find((entry) => entry === input.markerColor) ??
    annotationColors.find((entry) => entry === input.drawColor) ??
    defaultAnnotationSettings.color;
  const formats: readonly OutputFormat[] = ['compact', 'standard', 'detailed', 'forensic'];
  return {
    color,
    clearAfterCopyOrSend:
      input.clearAfterCopyOrSend === true ||
      (input.clearAfterCopyOrSend == null &&
        (input.clearAfterCopy === true || input.clearAfterSend === true)),
    outputFormat:
      formats.find((entry) => entry === input.outputFormat) ??
      defaultAnnotationSettings.outputFormat,
  };
}

export function clearAfterConfirmedSend(
  settings: AnnotationSettings,
  sentRevision: number,
  currentRevision: number,
): boolean {
  return settings.clearAfterCopyOrSend && sentRevision === currentRevision;
}
