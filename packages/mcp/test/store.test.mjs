import assert from 'node:assert/strict';
import { access, mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { multipart, pruneImages } from '../src/http.mjs';
import { Store } from '../src/store.mjs';

const input = (id, sessionId = 'session1') => ({
  id,
  sessionId,
  projectId: 'project',
  revision: 1,
  feedback: 'Make this blue',
  component: { name: 'Button', bounds: { x: 1, y: 2, width: 30, height: 20 } },
});

test('store persists revisions, replies, deletion, and isolates session events', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mobmark-store-'));
  let store = new Store(directory);
  try {
    store.upsert(input('a1'), 'image1');
    store.upsert(input('a2', 'session2'));
    store.updateStatus('a1', 'acknowledged', 1);
    store.reply('a1', 'Working on it');
    assert.equal(store.upsert(input('a1')).status, 'acknowledged');
    store.upsert({
      ...input('a1'),
      revision: 2,
      feedback: 'Make this pink',
      removeScreenshot: true,
    });
    const cursor = store.cursor();
    assert.throws(() => store.updateStatus('a1', 'resolved', 1, 'Changed to blue'), /revision/i);
    assert.equal(store.cursor(), cursor);
    assert.equal(store.pending('session1')[0].status, 'pending');
    assert.equal(store.get('a1').screenshotId, null);
    assert.equal(store.get('a1').feedback, 'Make this pink');
    assert.equal(store.get('a1').thread.length, 1);
    assert.equal(
      store.changes(0, 'session1').events.every((event) => event.annotationId === 'a1'),
      true,
    );
    assert.equal(
      store.changes(0, 'session2').events.every((event) => event.annotationId === 'a2'),
      true,
    );
    store.delete('a1');
    assert.equal(store.changes(0, 'session1').events.at(-1).annotation, null);
    store.close();
    store = new Store(directory);
    assert.equal(store.get('a1'), null);
    assert.equal(store.get('a2').sessionId, 'session2');
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('multipart parser retains binary PNG bytes', () => {
  const png = Buffer.from([0, 13, 10, 255, 0, 45, 45]);
  const boundary = 'test-boundary';
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="annotation"\r\n\r\n{"id":"a1"}\r\n--${boundary}\r\nContent-Disposition: form-data; name="screenshot"; filename="capture.png"\r\nContent-Type: image/png\r\n\r\n`,
    ),
    png,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const parts = multipart(body, `multipart/form-data; boundary=${boundary}`);
  assert.equal(parts.get('annotation').toString(), '{"id":"a1"}');
  assert.deepEqual(parts.get('screenshot'), png);
});

test('old cursors request a snapshot after event retention prunes history', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mobmark-retention-'));
  const store = new Store(directory, { eventLimit: 3, pruneInterval: 1 });
  try {
    for (let i = 1; i <= 5; i += 1) {
      store.upsert(input(`a${i}`));
    }
    assert.deepEqual(store.changes(0, 'session1'), {
      cursor: 5,
      events: [],
      reset: true,
    });
    assert.equal(store.changes(2, 'session1').events.length, 3);
    assert.equal(store.snapshot('session1').annotations.length, 5);
    assert.equal(store.snapshot('session1').cursor, 5);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('image cleanup removes only old unreferenced PNG files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mobmark-images-'));
  const store = new Store(directory);
  const images = join(directory, 'images');
  await mkdir(images);
  const referenced = 'a'.repeat(64);
  const orphan = 'b'.repeat(64);
  const recent = 'c'.repeat(64);
  for (const id of [referenced, orphan, recent]) {
    await writeFile(join(images, `${id}.png`), 'png');
  }
  const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await Promise.all([referenced, orphan].map((id) => utimes(join(images, `${id}.png`), old, old)));
  try {
    store.upsert(input('a1'), referenced);
    assert.equal(await pruneImages(store), 1);
    await access(join(images, `${referenced}.png`));
    await access(join(images, `${recent}.png`));
    await assert.rejects(access(join(images, `${orphan}.png`)), { code: 'ENOENT' });
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('status changes are forward-only and idempotent within each revision', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'mobmark-status-'));
  const store = new Store(directory);
  t.after(async () => {
    store.close();
    await rm(directory, { recursive: true, force: true });
  });
  assert.equal(store.updateStatus('missing', 'resolved', 1), null);
  for (const terminal of ['resolved', 'dismissed']) {
    const id = `request-${terminal}`;
    store.upsert(input(id));
    const closed = store.updateStatus(id, terminal, 1, 'Final message');
    const cursor = store.cursor();
    assert.deepEqual(store.updateStatus(id, terminal, 1, 'Final message'), closed);
    for (const status of ['acknowledged', 'resolved', 'dismissed']) {
      if (status !== terminal) {
        assert.throws(() => store.updateStatus(id, status, 1), {
          status: 409,
        });
      }
    }
    assert.throws(() => store.updateStatus(id, 'pending', 1), {
      status: 400,
    });
    assert.equal(store.cursor(), cursor);
    assert.throws(
      () =>
        store.upsert({
          ...input(id, 'other'),
          revision: 2,
        }),
      { status: 409 },
    );
    assert.deepEqual(store.get(id), closed);
    assert.equal(store.pending('session1').length, 0);
    assert.equal(
      store.upsert({
        ...input(id),
        revision: 2,
      }).status,
      'pending',
    );
    const ack = store.updateStatus(id, 'acknowledged', 2);
    assert.deepEqual(store.updateStatus(id, 'acknowledged', 2), ack);
    assert.throws(() => store.updateStatus(id, 'acknowledged', 1), { status: 409 });
    assert.equal(store.updateStatus(id, terminal, 2).status, terminal);
    assert.equal(store.cursor(), cursor + 3);
  }
});
