import { type RefObject, useEffect, useRef } from 'react';
import { retryDelay } from '../sync/delivery.js';
import { probeMcp } from '../sync/mcp-client.js';

export interface MetroDiscovery {
  readonly autoConnect: boolean;
  /** The MobMark server address on the computer running Metro, if known. */
  readonly candidate: string | null;
  /** Without local requests to protect, following Metro to another project loses nothing. */
  readonly canSwitchProject: boolean;
  readonly canSync: boolean;
  connect(endpoint: string): Promise<boolean>;
  readonly connected: boolean;
  readonly endpointEdited: RefObject<boolean>;
  readonly endpointInput: string;
  offer(endpoint: string, message: string): void;
  readonly settingsOpen: boolean;
  readonly syncProjectId: RefObject<string | null>;
}

/**
 * Finds the MobMark server on the computer running Metro. In the background it connects,
 * retrying until the server starts, unless the person disconnected; in Settings it offers it.
 */
export function useMetroDiscovery(options: MetroDiscovery): void {
  const latest = useRef(options);
  latest.current = options;
  const { autoConnect, candidate, endpointInput, settingsOpen } = options;
  const active = options.canSync && !options.connected;
  const offering = settingsOpen && !endpointInput.trim();
  const connecting = autoConnect && !settingsOpen;

  useEffect(() => {
    if (!(active && candidate && (offering || connecting))) {
      return;
    }
    const probe = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    const settled = async (projectId: string): Promise<boolean> => {
      const current = latest.current;
      if (probe.signal.aborted || current.endpointEdited.current) {
        return true;
      }
      const known = current.syncProjectId.current;
      const sameProject = !known || known === projectId;
      if (offering) {
        current.offer(
          candidate,
          sameProject
            ? 'MobMark found. Tap Connect to use it.'
            : 'MobMark found for another project. Tap Connect to switch to it.',
        );
        return true;
      }
      return (sameProject || current.canSwitchProject) && (await current.connect(candidate));
    };
    const run = async () => {
      const done = await probeMcp(candidate, 2500, probe.signal).then(settled, () => false);
      if (!(done || probe.signal.aborted) && connecting) {
        timer = setTimeout(run, retryDelay(attempt++));
      }
    };
    run();
    return () => {
      probe.abort();
      clearTimeout(timer);
    };
  }, [active, candidate, offering, connecting]);
}
