import type { Delivered, Identified } from '../types/copy-delivery.js';

/** Only queue requests whose current revision is not already on the mcp. */
export function pendingCopyDelivery(
  annotations: readonly Identified[],
  revisions: Readonly<Record<string, number>>,
  remote: Readonly<Record<string, Delivered>>,
): Readonly<Record<string, number>> {
  const pending: Record<string, number> = {};
  for (const { id } of annotations) {
    const revision = revisions[id] ?? 1;
    if ((remote[id]?.revision ?? 0) < revision) {
      pending[id] = revision;
    }
  }
  return pending;
}

/** True when the MCP server already has the latest revision of every annotation. */
export function allDelivered(
  annotations: readonly Identified[],
  revisions: Readonly<Record<string, number>>,
  remote: Readonly<Record<string, Delivered>>,
): boolean {
  return (
    annotations.length > 0 &&
    Object.keys(pendingCopyDelivery(annotations, revisions, remote)).length === 0
  );
}

/** A stale acknowledgement must not complete a newer copied revision. */
export function confirmCopyDelivery(
  pending: Readonly<Record<string, number>>,
  id: string,
  deliveredRevision: number,
): Readonly<Record<string, number>> {
  if (pending[id] === undefined || deliveredRevision < pending[id]) {
    return pending;
  }
  const next = { ...pending };
  delete next[id];
  return next;
}
