import type { Annotation } from './core.js';
import type { AnnotationSettings } from './settings.js';

export interface McpConnection {
  readonly endpoint: string;
  readonly projectId: string;
}

export interface RemoteAnnotation {
  readonly id: string;
  readonly revision: number;
  readonly screenshotId: string | null;
  readonly status: 'pending' | 'acknowledged' | 'resolved' | 'dismissed';
  readonly thread: readonly {
    author: string;
    message: string;
    createdAt: string;
  }[];
}

export interface McpChange {
  readonly annotation: RemoteAnnotation | null;
  readonly annotationId: string;
  readonly createdAt?: string;
  readonly kind: string;
  readonly sequence: number;
}

export interface McpChanges {
  readonly cursor: number;
  readonly events: readonly McpChange[];
  readonly reset?: boolean;
}

export interface McpSnapshot {
  readonly annotations: readonly RemoteAnnotation[];
  readonly cursor: number;
}

export interface PersistedAnnotations {
  /** False after the person disconnects, so a reload does not reconnect by itself. */
  readonly autoConnect?: boolean;
  readonly connection: McpConnection | null;
  readonly cursor: number;
  readonly deviceKeys?: Readonly<Record<string, string>>;
  readonly items: readonly Annotation[];
  readonly pendingDeletes: readonly string[];
  readonly queuedIds: readonly string[];
  readonly remote: Readonly<Record<string, RemoteAnnotation>>;
  readonly revisions: Readonly<Record<string, number>>;
  readonly sessionId: string;
  readonly settings?: AnnotationSettings;
  readonly syncProjectId?: string | null;
}

/** Host app storage; screenshot files must be copied out of temporary capture storage. */
export interface AnnotationPersistence {
  load(): Promise<PersistedAnnotations | null>;
  removeScreenshot(uri: string): Promise<void>;
  retainScreenshot(uri: string, annotationId: string): Promise<string>;
  save(value: PersistedAnnotations): Promise<void>;
}
