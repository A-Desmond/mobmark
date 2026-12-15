import assert from 'node:assert/strict';
import test from 'node:test';
import { endpointFromMetroUrl } from '../dist/sync/mcp-discovery.js';

test('Metro LAN addresses yield the local MobMark endpoint', () => {
  assert.equal(
    endpointFromMetroUrl('http://192.168.1.24:8081/index.bundle?platform=ios'),
    'http://192.168.1.24:4748',
  );
  assert.equal(endpointFromMetroUrl('http://10.0.2.2:8081/index.bundle'), 'http://10.0.2.2:4748');
  assert.equal(
    endpointFromMetroUrl('http://172.20.1.3:8081/index.bundle', 5858),
    'http://172.20.1.3:5858',
  );
  assert.equal(endpointFromMetroUrl('http://localhost:8081/index.bundle'), 'http://localhost:4748');
});

test('Metro tunnel and public addresses do not become MCP connection candidates', () => {
  assert.equal(endpointFromMetroUrl('https://example.exp.direct/index.bundle'), null);
  assert.equal(endpointFromMetroUrl('http://8.8.8.8:8081/index.bundle'), null);
  assert.equal(endpointFromMetroUrl('file:///app/index.bundle'), null);
  assert.equal(endpointFromMetroUrl('not a URL'), null);
  assert.equal(endpointFromMetroUrl('http://192.168.1.24:8081/index.bundle', 0), null);
});
