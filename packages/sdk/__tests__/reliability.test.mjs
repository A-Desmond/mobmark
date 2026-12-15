import assert from 'node:assert/strict';
import test from 'node:test';
import { createWriter, restore } from '../dist/state/persistence.js';
import { DeliveryError, deliverBatch } from '../dist/sync/delivery.js';

test('restore distinguishes a fresh install from broken storage', async () => {
  assert.equal(await restore({ load: async () => null }), null);
  await assert.rejects(
    restore({
      load: async () => ({
        items: [],
        sessionId: 's',
      }),
    }),
    /Invalid saved/,
  );
  await assert.rejects(
    restore({
      load: async () => {
        throw new Error('disk');
      },
    }),
    /disk/,
  );
});

test('persistence serializes writes and keeps the newest snapshot after a failed write', async () => {
  const writes = [];
  let fail,
    errors = 0;
  const write = createWriter(
    {
      save(snapshot) {
        writes.push(snapshot.cursor);
        if (snapshot.cursor === 1) {
          return new Promise((_, reject) => {
            fail = reject;
          });
        }
      },
    },
    () => errors++,
  );
  const first = write({ cursor: 1 });
  await write({ cursor: 2 });
  await write({ cursor: 3 });
  assert.deepEqual(writes, [1]);
  fail(new Error('disk'));
  await first;
  assert.deepEqual(writes, [1, 3]);
  assert.equal(errors, 1);
});

test('failed uploads do not block later items and only transient errors retry', async () => {
  const delivered = [],
    rejected = [];
  const retry = await deliverBatch(
    ['oversize', 'offline', 'busy', 'good'],
    async (id) => {
      if (id === 'oversize') {
        throw new DeliveryError('large', 413);
      }
      if (id === 'offline') {
        throw new Error('offline');
      }
      if (id === 'busy') {
        throw new DeliveryError('rate limited', 429);
      }
      delivered.push(id);
    },
    (id) => rejected.push(id),
  );
  assert.deepEqual(delivered, ['good']);
  assert.deepEqual(rejected, ['oversize']);
  assert.equal(retry, true);
  assert.equal(
    await deliverBatch(
      ['bad'],
      async () => {
        throw new DeliveryError('bad', 400);
      },
      () => {
        /* Intentionally inert callback. */
      },
    ),
    false,
  );
});
