import { isBounds } from '../shared/geometry.js';
import type {
  AnnotationPersistence,
  PersistedAnnotations,
  RemoteAnnotation,
} from '../types/mcp.js';

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
export const id = (value: unknown) =>
  typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const counter = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;

export function validRemote(value: unknown): value is RemoteAnnotation {
  return (
    record(value) &&
    id(value.id) &&
    counter(value.revision) &&
    Number(value.revision) > 0 &&
    ['pending', 'acknowledged', 'dismissed', 'resolved'].includes(String(value.status)) &&
    (value.screenshotId === null || typeof value.screenshotId === 'string') &&
    Array.isArray(value.thread) &&
    value.thread.every(
      (entry) =>
        record(entry) &&
        typeof entry.message === 'string' &&
        typeof entry.author === 'string' &&
        typeof entry.createdAt === 'string',
    )
  );
}

export async function restore(
  storage: AnnotationPersistence,
): Promise<PersistedAnnotations | null> {
  const data = await storage.load();
  if (data === null) {
    return null;
  }
  if (
    !(
      data &&
      id(data.sessionId) &&
      counter(data.cursor) &&
      Array.isArray(data.items) &&
      data.items.every(
        (item) =>
          id(item?.id) &&
          typeof item.feedback === 'string' &&
          typeof item.createdAt === 'string' &&
          typeof item.component?.name === 'string' &&
          isBounds(item.component.bounds) &&
          (item.screenshotRemoved === undefined || typeof item.screenshotRemoved === 'boolean') &&
          (!item.screenshot || typeof item.screenshot.uri === 'string'),
      ) &&
      Array.isArray(data.queuedIds) &&
      data.queuedIds.every(id)
    ) ||
    (data.pendingDeletes !== undefined &&
      !(Array.isArray(data.pendingDeletes) && data.pendingDeletes.every(id))) ||
    !record(data.revisions) ||
    !Object.values(data.revisions).every(counter) ||
    !record(data.remote) ||
    !Object.values(data.remote).every(validRemote) ||
    (data.autoConnect !== undefined && typeof data.autoConnect !== 'boolean') ||
    (data.connection &&
      (typeof data.connection.endpoint !== 'string' || !id(data.connection.projectId))) ||
    (data.deviceKeys !== undefined &&
      !(
        record(data.deviceKeys) &&
        Object.values(data.deviceKeys).every(
          (key) => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key),
        )
      ))
  ) {
    throw new Error('Invalid saved MobMark session');
  }
  return data;
}

// Coalesce pending writes, but never drop the final snapshot on unmount.
export function createWriter(storage: AnnotationPersistence, onError: () => void) {
  let latest: PersistedAnnotations | undefined;
  let writing = false;
  return async (value: PersistedAnnotations) => {
    latest = value;
    if (writing) {
      return;
    }
    writing = true;
    try {
      while (latest) {
        const snapshot = latest;
        latest = undefined;
        try {
          await storage.save(snapshot);
        } catch {
          onError();
        }
      }
    } finally {
      writing = false;
    }
  };
}
