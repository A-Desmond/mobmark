import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import * as modules from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createMcpServer } from '../packages/mcp/src/http.mjs';
import { createToolHandler } from '../packages/mcp/src/mcp.mjs';
import { Store } from '../packages/mcp/src/store.mjs';
import { inProcessFetch } from '../packages/mcp/test/in-process-fetch.mjs';
import { saveAnnotation } from '../packages/sdk/dist/state/annotations.js';

test('SDK and MCP agree on session ownership, revision, screenshot and status', {
  skip: !modules.registerHooks && 'Node 22.15 or newer required for native module substitutes',
}, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mobmark-contract-'));
  const store = new Store(dir);
  const mcp = createMcpServer({
    store,
    projectId: 'project1',
    agentToken: 'private',
  });
  const baseUrl = 'http://mobmark.test';
  const fetchImpl = inProcessFetch(mcp);
  const agent = createToolHandler({ baseUrl, token: 'private', fetchImpl });
  const original = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  const hooks = modules.registerHooks({
    resolve(specifier, context, next) {
      let code = null;
      if (specifier === 'expo/fetch') {
        code = 'export const fetch = globalThis.fetch;';
      } else if (specifier === 'expo-file-system') {
        code =
          "export class File extends Blob { exists = true; constructor() { super([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQVDL+DwACFAFmBODefwAAAABJRU5ErkJggg==', 'base64')]); } }";
      }
      if (code) {
        return {
          shortCircuit: true,
          url: `data:text/javascript,${encodeURIComponent(code)}`,
        };
      }
      return next(specifier, context);
    },
  });
  t.after(async () => {
    hooks.deregister();
    globalThis.fetch = original;
    await mcp.close();
    store.close();
    await rm(dir, { recursive: true, force: true });
  });
  const { connectMcp, McpClient, newDeviceKey } = await import(
    '../packages/sdk/dist/sync/mcp-client.js'
  );
  const connection = await connectMcp(baseUrl);
  const phone = new McpClient(connection, 'test_session', await newDeviceKey(connection));
  await phone.verifySession();
  const item = {
    id: 'item1',
    feedback: 'Red',
    component: {
      name: 'Text',
      bounds: {
        x: 0,
        y: 0,
        width: 12,
        height: 12,
      },
      source: {
        file: 'app/(tabs)/_layout.tsx',
        line: 25,
        kind: 'call-site',
        via: 'navigation',
      },
    },
  };
  const withImage = { ...item, screenshot: { uri: '/test.png' } };
  const paused = new AbortController();
  paused.abort();
  await assert.rejects(phone.send(item, 1, undefined, paused.signal), /cancelled/);
  await assert.rejects(phone.snapshot(paused.signal), /cancelled/);
  await assert.rejects(phone.changes(0, paused.signal), /cancelled/);
  assert.equal((await phone.snapshot()).annotations.length, 0);
  const sent = await phone.send(withImage, 1);
  assert.ok(sent.screenshotId);
  const pending = await agent('mobmark_get_pending');
  assert.deepEqual(
    JSON.parse(pending.content[0].text).annotations[0].component.source,
    item.component.source,
  );
  const other = new McpClient(connection, 'test_session', await newDeviceKey(connection));
  await assert.rejects(other.verifySession(), /Wrong device/);
  await assert.rejects(other.snapshot(), /Wrong device/);
  const annotationId = item.id;
  const first = await phone.changes(0);
  assert.equal(first.events[0].annotation.status, 'pending');
  // Backgrounding during an open subscription must release the HTTP waiter.
  const background = new AbortController();
  const subscribed = new Promise((resolve) => mcp.server.once('request', resolve));
  const waiting = phone.changes(first.cursor, background.signal);
  await subscribed;
  background.abort();
  await assert.rejects(waiting, { name: 'AbortError' });
  const second = await phone.send({ ...item, feedback: 'Blue' }, 2);
  assert.equal(second.screenshotId, sent.screenshotId);
  const stale = await agent('mobmark_resolve', { annotationId, revision: 1 });
  assert.equal(stale.isError, true);
  await agent('mobmark_resolve', {
    annotationId,
    revision: 2,
    summary: 'Changed to blue',
  });
  const final = await phone.changes(first.cursor);
  assert.equal(final.events.at(-1).annotation.status, 'resolved');
  const removed = saveAnnotation([withImage], item);
  const [edited] = saveAnnotation(JSON.parse(JSON.stringify(removed)), {
    ...item,
    feedback: 'Green',
  });
  const third = await phone.send(edited, 3);
  assert.equal(third.screenshotId, null);
  assert.equal(third.status, 'pending');
  const [reattached] = saveAnnotation([edited], withImage);
  assert.equal(reattached.screenshotRemoved, undefined);
  assert.ok((await phone.send(reattached, 4)).screenshotId);
  await assert.rejects(phone.delete(item.id, paused.signal), /cancelled/);
  assert.equal((await phone.snapshot()).annotations.length, 1);
  await phone.delete(item.id);
  assert.equal((await phone.snapshot()).annotations.length, 0);
});
