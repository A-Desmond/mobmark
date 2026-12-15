import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createMcpServer } from '../src/http.mjs';
import { createToolHandler } from '../src/mcp.mjs';
import { Store } from '../src/store.mjs';

const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQVDL+DwACFAFmBODefwAAAABJRU5ErkJggg==',
  'base64',
);

test('phone upload reaches MCP, status and reply return to phone', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mobmark-'));
  const store = new Store(dir);
  const mcp = createMcpServer({
    store,
    host: '127.0.0.1',
    port: 0,
    projectId: 'projectA',
    agentToken: 'agent-secret',
  });
  let address;
  try {
    address = await mcp.listen();
  } catch (error) {
    store.close();
    await rm(dir, { recursive: true, force: true });
    if (error.code === 'EPERM' || error.code === 'EACCES') {
      t.skip('Loopback listeners are blocked in this environment');
      return;
    }
    throw error;
  }
  const url = `http://127.0.0.1:${address.port}`;
  const annotation = {
    id: 'ann1',
    sessionId: 'session1',
    projectId: 'projectA',
    revision: 1,
    deviceName: 'iPhone',
    screen: 'profile',
    feedback: 'Make this blue',
    component: {
      name: 'Button',
      bounds: {
        x: 1,
        y: 2,
        width: 30,
        height: 20,
      },
      source: {
        file: 'apps/example/screens/profile/ProfileScreen.tsx',
        line: 19,
        kind: 'call-site',
      },
    },
  };
  try {
    const key = await (
      await fetch(`${url}/v1/device-key`, {
        method: 'POST',
      })
    ).json();
    const headers = { 'x-mobmark-device': key.key };
    const form = new FormData();
    form.append('annotation', JSON.stringify(annotation));
    form.append(
      'screenshot',
      new Blob([pixel], {
        type: 'image/png',
      }),
      'screenshot.png',
    );
    const upload = await fetch(`${url}/v1/annotations/ann1`, {
      method: 'PUT',
      headers,
      body: form,
    });
    assert.equal(upload.status, 200);
    const saved = await upload.json();
    assert.equal(saved.screenshotId.length, 64);
    assert.equal(saved.screenshot.width, 1);
    assert.equal(saved.component.source.file, annotation.component.source.file);
    const tool = createToolHandler({
      baseUrl: url,
      token: 'agent-secret',
    });
    const pending = await tool('mobmark_get_pending');
    assert.equal(JSON.parse(pending.content[0].text).annotations[0].id, 'ann1');
    const image = await tool('mobmark_get_screenshot', {
      annotationId: 'ann1',
    });
    assert.equal(image.content[1].type, 'image');
    assert.deepEqual(Buffer.from(image.content[1].data, 'base64'), pixel);
    await tool('mobmark_acknowledge', {
      revision: 1,
      annotationId: 'ann1',
    });
    await tool('mobmark_reply', {
      annotationId: 'ann1',
      message: 'I am checking it.',
    });
    const result = await tool('mobmark_resolve', {
      revision: 1,
      annotationId: 'ann1',
      summary: 'Changed and verified.',
    });
    assert.equal(JSON.parse(result.content[0].text).status, 'resolved');
    const phone = await fetch(`${url}/v1/annotations/ann1?sessionId=session1`, { headers });
    assert.equal((await phone.json()).thread.length, 2);
    const duplicate = await fetch(`${url}/v1/annotations/ann1`, {
      method: 'PUT',
      headers: {
        ...headers,
        'content-type': 'application/json',
      },
      body: JSON.stringify(annotation),
    });
    assert.equal((await duplicate.json()).status, 'resolved');
    const denied = await fetch(`${url}/v1/pending`);
    assert.equal(denied.status, 403);
  } finally {
    await mcp.close();
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
