export { outputFormats, toMarkdown } from './export/markdown.js';
export {
  normalizeInspectorData,
  normalizeSource,
  sourceFromInspectorData,
} from './inspector/normalize.js';
export { clampPoint, containsPoint, isBounds } from './shared/geometry.js';
export { deleteAnnotation, saveAnnotation } from './state/annotations.js';
export { transition } from './state/session.js';
export {
  annotationColors,
  defaultAnnotationSettings,
  normalizeAnnotationSettings,
} from './state/settings.js';
export type {
  Annotation,
  Bounds,
  ComponentInfo,
  InspectionResult,
  InspectorAdapter,
  Point,
  SafeValue,
  ScreenshotAttachment,
  SourceLocation,
} from './types/core.js';
export type { OutputFormat } from './types/export.js';
export type {
  AnnotationPersistence,
  McpConnection,
  PersistedAnnotations,
  RemoteAnnotation,
} from './types/mcp.js';
export type { AnnotationProviderProps, MobmarkProviderProps } from './types/provider.js';
export type { Session, SessionAction } from './types/session.js';
export type { AnnotationColor, AnnotationSettings } from './types/settings.js';
