import { fetch as expoFetch } from 'expo/fetch';
import { File } from 'expo-file-system';
import { validRemote } from '../state/persistence.js';
import type { Annotation } from '../types/core.js';
import type { McpChanges, McpConnection, McpSnapshot, RemoteAnnotation } from '../types/mcp.js';
import { DeliveryError } from './delivery.js';

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 15_000,
): Promise<Response> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (init?.signal?.aborted) {
    throw new Error('Request cancelled');
  }
  init?.signal?.addEventListener('abort', cancel);
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await expoFetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', cancel);
  }
}

function normalizeEndpoint(endpoint: string): string {
  const url = new URL(endpoint.trim());
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Enter an HTTP or HTTPS MCP URL');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Enter only the MCP address and port');
  }
  return url.origin;
}

export async function probeMcp(
  endpoint: string,
  timeoutMs = 2500,
  signal?: AbortSignal,
): Promise<string> {
  const base = normalizeEndpoint(endpoint);
  const response = await fetchWithTimeout(
    `${base}/health`,
    signal ? { signal } : undefined,
    timeoutMs,
  );
  if (!response.ok) {
    throw new Error('MCP is unavailable');
  }
  const health = (await response.json()) as {
    service?: unknown;
    phoneAuth?: unknown;
    projectId?: unknown;
  };
  if (health.service !== 'mobmark' || typeof health.projectId !== 'string') {
    throw new Error('This is not a MobMark MCP server');
  }
  if (health.phoneAuth !== 'session') {
    throw new Error('Update and restart MobMark MCP for device sessions');
  }
  return health.projectId;
}

export async function connectMcp(
  endpoint: string,
  expectedProjectId?: string,
  timeoutMs = 15_000,
  signal?: AbortSignal,
): Promise<McpConnection> {
  const base = normalizeEndpoint(endpoint);
  const projectId = await probeMcp(base, timeoutMs, signal);
  if (expectedProjectId && projectId !== expectedProjectId) {
    throw new Error('MCP belongs to a different project');
  }
  return { endpoint: base, projectId };
}

export async function newDeviceKey(
  connection: McpConnection,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetchWithTimeout(`${connection.endpoint}/v1/device-key`, {
    method: 'POST',
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    throw new Error('Unable to set up device session');
  }
  const { key } = (await response.json()) as { key?: unknown };
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) {
    throw new Error('Invalid device key');
  }
  return key;
}

export class McpClient {
  constructor(
    readonly connection: McpConnection,
    readonly sessionId: string,
    private deviceKey?: string,
    readonly deviceName = 'Mobile device',
  ) {}

  private enrolling?: Promise<string> | undefined;
  private async sessionKey(): Promise<string> {
    if (this.deviceKey) {
      return this.deviceKey;
    }
    try {
      this.enrolling ??= newDeviceKey(this.connection);
      this.deviceKey = await this.enrolling;
      return this.deviceKey;
    } finally {
      this.enrolling = undefined;
    }
  }

  private async request(path: string, init?: RequestInit, timeoutMs = 15_000): Promise<Response> {
    if (init?.signal?.aborted) {
      throw new Error('Request cancelled');
    }
    const headers = new Headers(init?.headers);
    headers.set('x-mobmark-device', await this.sessionKey());
    const response = await fetchWithTimeout(
      this.connection.endpoint + path,
      { ...init, headers },
      timeoutMs,
    );
    if (!response.ok) {
      let reason = `MCP returned ${response.status}`;
      try {
        const data = (await response.json()) as {
          error?: string;
        };
        if (data.error) {
          reason = data.error;
        }
      } catch {
        /* Use status. */
      }
      throw new DeliveryError(reason, response.status);
    }
    return response;
  }

  async verifySession(signal?: AbortSignal): Promise<void> {
    const response = await this.request(
      `/v1/device/ready?sessionId=${encodeURIComponent(this.sessionId)}`,
      signal ? { signal } : {},
      3500,
    );
    const data = (await response.json()) as {
      projectId?: unknown;
    };
    if (data.projectId !== this.connection.projectId) {
      throw new Error('MCP project changed');
    }
  }

  async send(
    annotation: Annotation,
    revision: number,
    removeScreenshot = !annotation.screenshot && annotation.screenshotRemoved === true,
    signal?: AbortSignal,
  ): Promise<RemoteAnnotation> {
    const metadata = {
      id: annotation.id,
      sessionId: this.sessionId,
      projectId: this.connection.projectId,
      revision,
      deviceName: this.deviceName,
      feedback: annotation.feedback,
      component: annotation.component,
      screen: annotation.component.source?.file ?? undefined,
      removeScreenshot,
    };
    let body: BodyInit;
    let headers: HeadersInit | undefined;
    if (annotation.screenshot) {
      const form = new FormData();
      form.append('annotation', JSON.stringify(metadata));
      const uri = annotation.screenshot.uri.startsWith('/')
        ? `file://${annotation.screenshot.uri}`
        : annotation.screenshot.uri;
      const file = new File(uri);
      if (!file.exists || file.size > 12 * 1024 * 1024) {
        throw new DeliveryError('Screenshot missing or too large. Remove it and copy again.', 413);
      }
      form.append('screenshot', file);
      body = form;
    } else {
      body = JSON.stringify(metadata);
      headers = {
        'Content-Type': 'application/json',
      };
    }
    const response = await this.request(`/v1/annotations/${encodeURIComponent(annotation.id)}`, {
      method: 'PUT',
      ...(signal
        ? {
            signal,
          }
        : {}),
      body,
      ...(headers
        ? {
            headers,
          }
        : {}),
    });
    const result: unknown = await response.json();
    if (!validRemote(result) || result.id !== annotation.id || result.revision !== revision) {
      throw new DeliveryError('Unexpected delivery confirmation', 409);
    }
    return result;
  }

  async delete(annotationId: string, signal?: AbortSignal): Promise<void> {
    await this.request(
      `/v1/annotations/${encodeURIComponent(annotationId)}?sessionId=${encodeURIComponent(this.sessionId)}`,
      {
        method: 'DELETE',
        ...(signal
          ? {
              signal,
            }
          : {}),
      },
    );
  }

  async changes(after: number, signal?: AbortSignal): Promise<McpChanges> {
    const response = await this.request(
      `/v1/changes?after=${after}&wait=1&sessionId=${encodeURIComponent(this.sessionId)}`,
      signal ? { signal } : {},
      32_000,
    );
    const changes = (await response.json()) as McpChanges;
    if (
      !Number.isSafeInteger(changes?.cursor) ||
      changes.cursor < 0 ||
      !Array.isArray(changes.events) ||
      !changes.events.every(
        (e) =>
          typeof e?.annotationId === 'string' &&
          (e.annotation === null ||
            (validRemote(e.annotation) && e.annotation.id === e.annotationId)),
      )
    ) {
      throw new Error('Invalid MCP events');
    }
    return changes;
  }

  async snapshot(signal?: AbortSignal): Promise<McpSnapshot> {
    const response = await this.request(
      `/v1/snapshot?sessionId=${encodeURIComponent(this.sessionId)}`,
      signal ? { signal } : {},
    );
    const snapshot = (await response.json()) as McpSnapshot;
    if (
      !Number.isSafeInteger(snapshot?.cursor) ||
      snapshot.cursor < 0 ||
      !Array.isArray(snapshot.annotations) ||
      !snapshot.annotations.every(validRemote)
    ) {
      throw new Error('Invalid MCP snapshot');
    }
    return snapshot;
  }
}
