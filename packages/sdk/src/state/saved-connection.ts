import type { McpConnection } from '../types/mcp.js';
import { id, record } from './persistence.js';

/** What MobMark remembers between reloads when the app passes no persistence adapter. */
export interface SavedConnection {
  /** False after the person disconnects, so a reload does not reconnect by itself. */
  readonly autoConnect: boolean;
  readonly connection: McpConnection | null;
  readonly deviceKeys: Readonly<Record<string, string>>;
  readonly sessionId: string;
  readonly syncProjectId: string | null;
}

const deviceKey = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

/** Parses a saved connection; anything unreadable counts as nothing saved. */
export function parseSavedConnection(text: string): SavedConnection | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (
    !(
      record(data) &&
      typeof data.autoConnect === 'boolean' &&
      id(data.sessionId) &&
      (data.syncProjectId === null || id(data.syncProjectId)) &&
      record(data.deviceKeys) &&
      Object.entries(data.deviceKeys).every(([project, key]) => id(project) && deviceKey(key)) &&
      (data.connection === null ||
        (record(data.connection) &&
          typeof data.connection.endpoint === 'string' &&
          /^https?:\/\//.test(data.connection.endpoint) &&
          id(data.connection.projectId)))
    )
  ) {
    return null;
  }
  const connection = data.connection as McpConnection | null;
  return {
    autoConnect: data.autoConnect,
    connection: connection && { endpoint: connection.endpoint, projectId: connection.projectId },
    deviceKeys: data.deviceKeys as Record<string, string>,
    sessionId: data.sessionId as string,
    syncProjectId: data.syncProjectId as string | null,
  };
}
