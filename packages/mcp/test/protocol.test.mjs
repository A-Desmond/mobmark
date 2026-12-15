import assert from 'node:assert/strict';
import test from 'node:test';
import { negotiateProtocol } from '../src/mcp.mjs';

test('answers with the protocol version the client requested when supported', () => {
  for (const version of ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']) {
    assert.equal(negotiateProtocol(version), version);
  }
});

test('falls back to the latest known version for unknown or missing requests', () => {
  assert.equal(negotiateProtocol('2099-01-01'), '2025-11-25');
  assert.equal(negotiateProtocol(undefined), '2025-11-25');
  assert.equal(negotiateProtocol(42), '2025-11-25');
});
