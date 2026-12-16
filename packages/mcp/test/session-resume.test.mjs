import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createMcpServer } from '../src/http.mjs';
import { Store } from '../src/store.mjs';

async function start(dir) {
  const store = new Store(dir);
  const mcp = createMcpServer({
    store,
    host: '127.0.0.1',
    port: 0,
    projectId: 'projectA',
    agentToken: 'agent-secret',
  });
  const address = await mcp.listen().catch((error) => {
    store.close();
    throw error;
  });
  return {
    url: `http://127.0.0.1:${address.port}`,
    stop: async () => {
      await mcp.close();
      store.close();
    },
  };
}

const ready = (url, key, sessionId = 'session1') =>
  fetch(`${url}/v1/device/ready?sessionId=${sessionId}`, {
    headers: { 'x-mobmark-device': key },
  });

// The app saves its session ID and device key, then reuses them after a reload.
test('a reloaded app resumes its session, also after the server restarts', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mobmark-'));
  let server;
  try {
    server = await start(dir);
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    if (error.code === 'EPERM' || error.code === 'EACCES') {
      t.skip('Loopback listeners are blocked in this environment');
      return;
    }
    throw error;
  }
  try {
    const { key } = await (await fetch(`${server.url}/v1/device-key`, { method: 'POST' })).json();
    const form = new FormData();
    form.append(
      'annotation',
      JSON.stringify({
        id: 'ann1',
        sessionId: 'session1',
        projectId: 'projectA',
        revision: 1,
        deviceName: 'iPhone',
        screen: 'home',
        feedback: 'Make this blue',
        component: { name: 'Button', bounds: { x: 0, y: 0, width: 10, height: 10 } },
      }),
    );
    const upload = await fetch(`${server.url}/v1/annotations/ann1`, {
      method: 'PUT',
      headers: { 'x-mobmark-device': key },
      body: form,
    });
    assert.equal(upload.status, 200);

    // Reload: same session ID and key.
    assert.equal((await ready(server.url, key)).status, 200);

    await server.stop();
    server = await start(dir);
    const resumed = await ready(server.url, key);
    assert.equal(resumed.status, 200);
    assert.equal((await resumed.json()).projectId, 'projectA');

    // Another device cannot take over the saved session.
    const { key: other } = await (
      await fetch(`${server.url}/v1/device-key`, { method: 'POST' })
    ).json();
    assert.equal((await ready(server.url, other)).status, 403);
  } finally {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
  }
});
