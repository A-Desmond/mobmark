import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSavedConnection } from '../dist/state/saved-connection.js';

const key = 'a'.repeat(64);
const saved = {
  autoConnect: true,
  connection: { endpoint: 'http://192.168.1.20:4748', projectId: 'project_1' },
  deviceKeys: { project_1: key },
  sessionId: 'session_1_abc',
  syncProjectId: 'project_1',
};

test('restores a saved connection', () => {
  assert.deepEqual(parseSavedConnection(JSON.stringify(saved)), saved);
});

test('restores a disconnected state', () => {
  const disconnected = { ...saved, autoConnect: false, connection: null };
  assert.deepEqual(parseSavedConnection(JSON.stringify(disconnected)), disconnected);
});

test('treats damaged or unexpected files as nothing saved', () => {
  for (const text of [
    '',
    '{not json',
    'null',
    '[]',
    JSON.stringify({ ...saved, autoConnect: 'yes' }),
    JSON.stringify({ ...saved, sessionId: '../../etc' }),
    JSON.stringify({ ...saved, deviceKeys: { project_1: 'short' } }),
    JSON.stringify({ ...saved, connection: { endpoint: 'javascript:alert(1)', projectId: 'p' } }),
    JSON.stringify({ ...saved, connection: { endpoint: 'http://x', projectId: 'bad id' } }),
  ]) {
    assert.equal(parseSavedConnection(text), null, text);
  }
});

test('ignores extra fields', () => {
  const restored = parseSavedConnection(
    JSON.stringify({ ...saved, connection: { ...saved.connection, extra: 1 }, extra: 2 }),
  );
  assert.deepEqual(restored, saved);
});
