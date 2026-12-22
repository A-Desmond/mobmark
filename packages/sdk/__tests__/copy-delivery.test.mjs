import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allDelivered,
  confirmCopyDelivery,
  pendingCopyDelivery,
} from '../dist/state/copy-delivery.js';

test('copy queues only revisions absent from MCP', () => {
  const pending = pendingCopyDelivery(
    [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    { a: 2, b: 3, c: 1 },
    { a: { revision: 2 }, b: { revision: 2 } },
  );
  assert.deepEqual(pending, { b: 3, c: 1 });
});

test('copy is confirmed only after every requested revision arrives', () => {
  const pending = { a: 2, b: 1 };
  assert.equal(confirmCopyDelivery(pending, 'a', 1), pending);
  assert.deepEqual(confirmCopyDelivery(pending, 'a', 2), { b: 1 });
  assert.deepEqual(confirmCopyDelivery(confirmCopyDelivery(pending, 'a', 2), 'b', 1), {});
});

test('everything counts as delivered only when MCP has each latest revision', () => {
  assert.equal(allDelivered([], {}, {}), false);
  assert.equal(allDelivered([{ id: 'a' }], { a: 2 }, { a: { revision: 1 } }), false);
  assert.equal(allDelivered([{ id: 'a' }, { id: 'b' }], { a: 2 }, { a: { revision: 2 } }), false);
  assert.equal(
    allDelivered([{ id: 'a' }, { id: 'b' }], { a: 2 }, { a: { revision: 2 }, b: { revision: 1 } }),
    true,
  );
});
