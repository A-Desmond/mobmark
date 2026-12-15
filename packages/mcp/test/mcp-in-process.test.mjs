import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createMcpServer } from '../src/http.mjs';
import { createToolHandler } from '../src/mcp.mjs';
import { Store } from '../src/store.mjs';
import { inProcessFetch } from './in-process-fetch.mjs';

const imageBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQVDL+DwACFAFmBODefwAAAABJRU5ErkJggg==',
  'base64',
);
const projectId = 'project-test';
const baseUrl = 'http://mcp.test';
const annotation = (id, sessionId, revision = 1) => ({
  id,
  sessionId,
  projectId,
  revision,
  deviceName: 'Expo Go',
  feedback: 'Change the button color',
  component: {
    name: 'Button',
    selectionMode: 'area',
    bounds: { x: 15, y: 30, width: 100, height: 40 },
    source: {
      file: 'apps/example/screens/profile/ProfileScreen.tsx',
      line: 19,
      kind: 'call-site',
    },
  },
});

const deviceHeaders = { 'x-mobmark-device': 'a'.repeat(64) };
const agentResult = (result) => JSON.parse(result.content[0].text);

test('phone upload, MCP image, agent reply, and status round trip', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mobmark-roundtrip-'));
  const store = new Store(directory);
  const mcp = createMcpServer({
    store,
    projectId,
    agentToken: 'agent-token',
  });
  const fetch = inProcessFetch(mcp);
  const agent = createToolHandler({
    baseUrl,
    token: 'agent-token',
    fetchImpl: fetch,
  });
  try {
    const health = await (await fetch(`${baseUrl}/health`)).json();
    assert.equal(health.service, 'mobmark');
    assert.equal(health.phoneAuth, 'session');
    const form = new FormData();
    form.append('annotation', JSON.stringify(annotation('a1', 'session1')));
    form.append(
      'screenshot',
      new Blob([imageBytes], {
        type: 'image/png',
      }),
      'selection.png',
    );
    const upload = await fetch(`${baseUrl}/v1/annotations/a1`, {
      method: 'PUT',
      headers: deviceHeaders,
      body: form,
    });
    assert.equal(upload.status, 200);
    const saved = await upload.json();
    assert.equal(saved.component.source.file, 'apps/example/screens/profile/ProfileScreen.tsx');
    assert.equal(saved.screenshot.width, 1);
    assert.equal(saved.screenshot.height, 1);
    assert.match(saved.screenshotId, /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(saved).includes(imageBytes.toString('base64')), false);

    const pending = agentResult(await agent('mobmark_get_pending'));
    assert.equal(pending.annotations.length, 1);
    assert.equal(pending.annotations[0].component.source.line, 19);
    const screenshot = await agent('mobmark_get_screenshot', {
      annotationId: 'a1',
    });
    assert.equal(screenshot.content[1].mimeType, 'image/png');
    assert.deepEqual(Buffer.from(screenshot.content[1].data, 'base64'), imageBytes);

    assert.equal(
      agentResult(
        await agent('mobmark_acknowledge', {
          revision: 1,
          annotationId: 'a1',
        }),
      ).status,
      'acknowledged',
    );
    agentResult(
      await agent('mobmark_reply', {
        annotationId: 'a1',
        message: 'Checking the fixture.',
      }),
    );
    assert.equal(
      agentResult(
        await agent('mobmark_resolve', {
          revision: 1,
          annotationId: 'a1',
          summary: 'Changed to pink.',
        }),
      ).status,
      'resolved',
    );
    const cursor = store.cursor();
    const retryResolve = await agent('mobmark_resolve', {
      annotationId: 'a1',
      revision: 1,
      summary: 'Changed to pink.',
    });
    assert.equal(agentResult(retryResolve).thread.length, 2);
    const lateAck = await agent('mobmark_acknowledge', {
      annotationId: 'a1',
      revision: 1,
    });
    assert.equal(lateAck.isError, true);
    assert.match(lateAck.content[0].text, /409.*already resolved/);
    assert.equal(store.cursor(), cursor);
    const phoneChanges = await fetch(`${baseUrl}/v1/changes?after=1&sessionId=session1`, {
      headers: deviceHeaders,
    });
    assert.equal(phoneChanges.status, 200);
    const events = (await phoneChanges.json()).events;
    assert.equal(events.at(-1).annotation.status, 'resolved');
    assert.deepEqual(
      events.at(-1).annotation.thread.map((entry) => entry.message),
      ['Checking the fixture.', 'Changed to pink.'],
    );

    const retry = await fetch(`${baseUrl}/v1/annotations/a1`, {
      method: 'PUT',
      headers: {
        ...deviceHeaders,
        'content-type': 'application/json',
      },
      body: JSON.stringify(annotation('a1', 'session1')),
    });
    assert.equal((await retry.json()).status, 'resolved');
    assert.equal(store.get('a1').revision, 1);
    const edit = await fetch(`${baseUrl}/v1/annotations/a1`, {
      method: 'PUT',
      headers: deviceHeaders,
      body: JSON.stringify(annotation('a1', 'session1', 2)),
    });
    assert.equal((await edit.json()).screenshotId, saved.screenshotId);
    const broken = new FormData();
    broken.append('annotation', JSON.stringify(annotation('a1', 'session1', 3)));
    broken.append('screenshot', new Blob([imageBytes.subarray(0, 30)]), 'bad.png');
    assert.equal(
      (
        await fetch(`${baseUrl}/v1/annotations/a1`, {
          method: 'PUT',
          headers: deviceHeaders,
          body: broken,
        })
      ).status,
      415,
    );
    assert.equal(store.get('a1').revision, 2);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('MCP keeps agent routes private and enforces project and session isolation', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mobmark-security-'));
  const store = new Store(directory);
  const mcp = createMcpServer({
    store,
    projectId,
    agentToken: 'agent-token',
  });
  const fetch = inProcessFetch(mcp);
  const put = (item, headers = deviceHeaders) =>
    fetch(`${baseUrl}/v1/annotations/${item.id}`, {
      method: 'PUT',
      headers: {
        ...headers,
        'content-type': 'application/json',
      },
      body: JSON.stringify(item),
    });
  try {
    assert.equal((await fetch(`${baseUrl}/v1/sessions`)).status, 403);
    assert.equal((await fetch(`${baseUrl}/v1/pending`)).status, 403);
    assert.equal(
      (
        await fetch(`${baseUrl}/v1/annotations/a1/status`, {
          method: 'POST',
          body: JSON.stringify({
            status: 'resolved',
          }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/v1/annotations/a1/reply`, {
          method: 'POST',
          body: JSON.stringify({
            message: 'Unauthorized',
          }),
        })
      ).status,
      403,
    );
    assert.equal((await fetch(`${baseUrl}/v1/images/${'a'.repeat(64)}`)).status, 403);
    assert.equal(
      (
        await fetch(`${baseUrl}/v1/pending`, {
          headers: {
            authorization: 'Bearer agent-token',
          },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await put({
          ...annotation('a1', 'session1'),
          projectId: 'wrong',
        })
      ).status,
      403,
    );
    assert.equal((await put(annotation('a1', 'session1'))).status, 200);
    assert.equal((await put(annotation('a2', 'session2'))).status, 200);
    assert.equal((await put(annotation('a1', 'session2', 2))).status, 409);
    assert.equal(
      (
        await fetch(`${baseUrl}/v1/pending`, {
          headers: deviceHeaders,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/v1/annotations/a2?sessionId=session1`, {
          headers: deviceHeaders,
        })
      ).status,
      403,
    );
    const session1 = await fetch(`${baseUrl}/v1/changes?after=0&sessionId=session1`, {
      headers: deviceHeaders,
    });
    assert.deepEqual(
      (await session1.json()).events.map((event) => event.annotationId),
      ['a1'],
    );

    const update = await put({
      ...annotation('a1', 'session1', 2),
      removeScreenshot: true,
    });
    assert.equal((await update.json()).screenshotId, null);
    const agent = createToolHandler({
      baseUrl,
      token: 'agent-token',
      fetchImpl: fetch,
    });
    const stale = await agent('mobmark_resolve', {
      annotationId: 'a1',
      revision: 1,
    });
    assert.equal(stale.isError, true);
    assert.match(stale.content[0].text, /409/);
    assert.equal((await fetch(`${baseUrl}/v1/agent/ready`)).status, 403);
    assert.equal((await fetch(`${baseUrl}/v1/snapshot?sessionId=session1`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/v1/snapshot?sessionId=session1`, {
          headers: {
            'x-mobmark-device': 'b'.repeat(64),
          },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await put(annotation('a1', 'session1', 3), {
          'x-mobmark-device': 'b'.repeat(64),
        })
      ).status,
      403,
    );
    const remove = await fetch(`${baseUrl}/v1/annotations/a1?sessionId=session1`, {
      method: 'DELETE',
      headers: deviceHeaders,
    });
    assert.equal((await remove.json()).deleted, true);
    const changes = await fetch(`${baseUrl}/v1/changes?after=0&sessionId=session1`, {
      headers: deviceHeaders,
    });
    assert.equal((await changes.json()).events.at(-1).annotation, null);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('MCP watch wakes when the phone sends new feedback', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mobmark-watch-'));
  const store = new Store(directory);
  const mcp = createMcpServer({
    store,
    projectId,
    agentToken: 'agent-token',
  });
  const dispatch = inProcessFetch(mcp);
  let signalWatching;
  const watching = new Promise((resolve) => {
    signalWatching = resolve;
  });
  const fetchImpl = (url, init) => {
    if (url.includes('/v1/changes?') && url.includes('wait=1')) {
      signalWatching();
    }
    return dispatch(url, init);
  };
  const agent = createToolHandler({ baseUrl, token: 'agent-token', fetchImpl });
  try {
    const result = agent('mobmark_watch_annotations', {
      sessionId: 'session1',
    });
    await watching;
    await new Promise((resolve) => setImmediate(resolve));
    const upload = await dispatch(`${baseUrl}/v1/annotations/a1`, {
      method: 'PUT',
      headers: {
        ...deviceHeaders,
        'content-type': 'application/json',
      },
      body: JSON.stringify(annotation('a1', 'session1')),
    });
    assert.equal(upload.status, 200);
    const changes = agentResult(await result);
    assert.deepEqual(
      changes.events.map((event) => event.kind),
      ['annotation.added'],
    );
    assert.equal(changes.events[0].annotation.feedback, 'Change the button color');
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('phone can resync its session after the change cursor expires', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mobmark-resync-'));
  const store = new Store(directory, { eventLimit: 2, pruneInterval: 1 });
  const mcp = createMcpServer({ store, projectId, agentToken: 'agent-token' });
  const fetch = inProcessFetch(mcp);
  try {
    for (let i = 1; i <= 3; i += 1) {
      assert.equal(
        (
          await fetch(`${baseUrl}/v1/annotations/a${i}`, {
            method: 'PUT',
            headers: {
              ...deviceHeaders,
              'content-type': 'application/json',
            },
            body: JSON.stringify(annotation(`a${i}`, 'session1')),
          })
        ).status,
        200,
      );
    }
    const changes = await fetch(`${baseUrl}/v1/changes?after=0&sessionId=session1`, {
      headers: deviceHeaders,
    });
    assert.equal((await changes.json()).reset, true);
    const snapshot = await fetch(`${baseUrl}/v1/snapshot?sessionId=session1`, {
      headers: deviceHeaders,
    });
    assert.deepEqual(
      (await snapshot.json()).annotations.map((item) => item.id),
      ['a1', 'a2', 'a3'],
    );
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
