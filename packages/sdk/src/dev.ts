export { AnnotationModalLayer, AnnotationSheetLayer } from './components/NativeSurfaceLayer.js';
export { symbolicateInspectorSource } from './inspector/source-runtime.js';
/** @deprecated Use MobmarkProvider. */
export {
  MobmarkProvider,
  MobmarkProvider as AnnotationProvider,
} from './provider/MobmarkProvider.js';
export { connectMcp, McpClient, newDeviceKey } from './sync/mcp-client.js';
export type {
  AnnotationPersistence,
  McpConnection,
  PersistedAnnotations,
  RemoteAnnotation,
} from './types/mcp.js';
export type { AnnotationProviderProps, MobmarkProviderProps } from './types/provider.js';
export type { AnnotationColor, AnnotationSettings } from './types/settings.js';
