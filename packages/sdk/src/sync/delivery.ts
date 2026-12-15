import type { RemoteAnnotation } from '../types/mcp.js';

// The event stream may already have acknowledged or resolved this revision
// before the HTTP upload response arrives.
export function mergeConfirmation(
  current: Readonly<Record<string, RemoteAnnotation>>,
  result: RemoteAnnotation,
) {
  if ((current[result.id]?.revision ?? 0) >= result.revision) {
    return current;
  }
  return { ...current, [result.id]: result };
}

export class DeliveryError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function retryDelay(attempt: number) {
  return Math.round(
    Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)) * (0.8 + Math.random() * 0.4),
  );
}

export async function deliverBatch(
  ids: readonly string[],
  send: (id: string) => Promise<void>,
  rejected: (id: string, message: string) => void,
) {
  let retry = false;
  for (const id of ids) {
    try {
      await send(id);
    } catch (error) {
      if (
        error instanceof DeliveryError &&
        error.status >= 400 &&
        error.status < 500 &&
        ![408, 429].includes(error.status)
      ) {
        rejected(id, error.message);
      } else {
        retry = true;
      }
    }
  }
  return retry;
}
