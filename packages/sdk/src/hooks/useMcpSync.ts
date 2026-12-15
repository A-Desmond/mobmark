import type { Dispatch, RefObject, SetStateAction } from 'react';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { reportLatency } from '../shared/performance.js';
import { retryDelay } from '../sync/delivery.js';
import type { McpClient } from '../sync/mcp-client.js';
import type { Annotation } from '../types/core.js';
import type { McpChanges, McpSnapshot, RemoteAnnotation } from '../types/mcp.js';

export function useForeground() {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setActive(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  return active;
}

export function useDeliveryRetry(enabled: boolean, flush: () => Promise<boolean>) {
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let cancelled = false;
    let attempt = 0;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      const retry = await flush().catch(() => true);
      if (!cancelled && retry) {
        timer = setTimeout(run, retryDelay(attempt++));
      }
    };
    run();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, flush]);
}

type WatchOptions = {
  client: McpClient | null;
  cursor: number;
  itemsRef: RefObject<readonly Annotation[]>;
  setCursor: (value: number) => void;
  setReachable: (value: boolean) => void;
  setRemote: Dispatch<SetStateAction<Readonly<Record<string, RemoteAnnotation>>>>;
  needsVerification: boolean;
  onFailure: (signal: AbortSignal) => Promise<void>;
};

// Receiving updates is independent of uploads so a slow request cannot block either side.
export function useMcpEvents({
  client,
  cursor,
  itemsRef,
  setRemote,
  setCursor,
  setReachable,
  needsVerification,
  onFailure,
}: WatchOptions) {
  const recover = useRef(onFailure);
  recover.current = onFailure;
  useEffect(() => {
    if (!(client || needsVerification)) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let attempt = 0;
    async function poll(activeClient: NonNullable<typeof client>) {
      const subscribed = Date.now();
      const changes = await activeClient.changes(cursor, signal);
      if (signal.aborted) {
        return false;
      }
      const snapshot = changes.reset ? await activeClient.snapshot(signal) : null;
      if (signal.aborted) {
        return false;
      }
      setReachable(true);
      attempt = 0;
      if (snapshot || changes.events.length) {
        const ids = new Set(itemsRef.current.map((item) => item.id));
        reportChanges(changes, ids, subscribed);
        setRemote((current) => mergeChanges(current, ids, changes, snapshot));
      }
      const next = snapshot?.cursor ?? changes.cursor;
      if (next !== cursor) {
        setCursor(next);
        return false;
      }
      return true;
    }
    function handleFailure() {
      if (signal.aborted) {
        return;
      }
      setReachable(false);
      if (client) {
        return;
      }
      timer = setTimeout(listen, retryDelay(attempt++));
    }
    async function listen() {
      try {
        if (!client) {
          await recover.current(signal);
          return;
        }
        if (!(await poll(client))) {
          return;
        }
      } catch {
        handleFailure();
        return;
      }
      if (!signal.aborted) {
        timer = setTimeout(listen, 50);
      }
    }
    listen();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [client, cursor, needsVerification, itemsRef, setRemote, setCursor, setReachable]);
}

function reportChanges(changes: McpChanges, ids: Set<string>, subscribed: number) {
  // Ignore historical events on reconnect. Device and server clocks
  // must be in sync for this one-way estimate to be meaningful.
  if (__DEV__) {
    for (const event of changes.events) {
      if (
        !(
          ids.has(event.annotationId) &&
          event.createdAt &&
          ['annotation.acknowledged', 'annotation.resolved', 'annotation.dismissed'].includes(
            event.kind,
          )
        )
      ) {
        continue;
      }
      const changed = Date.parse(event.createdAt);
      if (changed >= subscribed) {
        reportLatency('MCP status (approx)', changed);
      }
    }
  }
}
function mergeChanges(
  current: Readonly<Record<string, RemoteAnnotation>>,
  ids: Set<string>,
  changes: McpChanges,
  snapshot: McpSnapshot | null,
) {
  const next: Record<string, RemoteAnnotation> = snapshot
    ? {}
    : {
        ...current,
      };
  for (const item of snapshot?.annotations ?? []) {
    if (ids.has(item.id)) {
      next[item.id] = item;
    }
  }
  for (const event of changes.events) {
    if (!(ids.has(event.annotationId) && event.annotation)) {
      delete next[event.annotationId];
    } else if ((next[event.annotationId]?.revision ?? 0) <= event.annotation.revision) {
      next[event.annotationId] = event.annotation;
    }
  }
  return next;
}
