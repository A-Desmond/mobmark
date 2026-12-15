import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceFromInspectorData } from '../dist/inspector/normalize.js';
import { percentile95 } from '../dist/shared/performance.js';
import { editorState, transition } from '../dist/state/session.js';
import { mergeConfirmation } from '../dist/sync/delivery.js';

const idle = { mode: 'idle' };
const ready = transition(idle, { type: 'START_SELECTION' });
const inspecting = transition(ready, { type: 'START_INSPECTION', requestId: 1 });
const hit = { type: 'INSPECTED', requestId: 1, component: { name: 'Text' } };

test('tap keeps the editor ready until the actual component has been highlighted', () => {
  assert.equal(editorState(idle, false, false), 'unmounted');
  assert.equal(editorState(ready, false, false), 'ready');
  assert.equal(editorState(inspecting, false, false), 'ready');
  const selected = transition(inspecting, hit);
  assert.equal(editorState(selected, true, true), 'ready');
  assert.equal(editorState(selected, true, false), 'open');
});

test('area preview and native capture can finish in either order', () => {
  const area = transition(inspecting, {
    ...hit,
    component: { name: 'Selected area', selectionMode: 'area' },
  });
  assert.equal(editorState(area, false, true), 'ready');
  assert.equal(editorState(area, true, true), 'ready');
  assert.equal(editorState(area, false, false), 'ready');
  assert.equal(editorState(area, true, false), 'open');
});

test('existing notes bypass the preview even when the toolbar is open', () => {
  assert.equal(editorState(idle, true, false), 'open');
  assert.equal(editorState(ready, true, false), 'open');
});

test('a late tap result cannot reopen a cancelled editor or replace the next selection', () => {
  const cancelled = transition(inspecting, { type: 'CANCEL' });
  assert.equal(editorState(transition(cancelled, hit), false, false), 'unmounted');
  const next = transition(transition(cancelled, { type: 'START_SELECTION' }), {
    type: 'START_INSPECTION',
    requestId: 2,
  });
  assert.equal(transition(next, hit), next);
});

test('ignore long Hermes bundle URLs without dropping the next grouped Expo file frame', () => {
  const url =
    'http://localhost:8081/index.ts.bundle?platform=ios&dev=true&' +
    'transform.engine=hermes&'.repeat(100);
  const source = sourceFromInspectorData({
    componentStack: `    at render (${url}:91234:50)\n    at Page (app/(tabs)/index.tsx?platform=ios:12:5)`,
  });
  assert.equal(source.file, 'app/(tabs)/index.tsx');
  assert.equal(source.line, 12);
  assert.equal(source.column, 5);
});

test('late upload confirmation cannot roll back a newer agent status or revision', () => {
  const current = {
    a: {
      id: 'a',
      revision: 2,
      status: 'resolved',
      thread: [{ message: 'Done' }],
    },
  };
  const result = { id: 'a', revision: 2, status: 'pending', thread: [] };
  assert.equal(mergeConfirmation(current, result), current);
  assert.equal(mergeConfirmation(current, { ...result, revision: 1 }), current);
  assert.equal(mergeConfirmation(current, { ...result, revision: 3 }).a.status, 'pending');
  assert.equal(mergeConfirmation({}, result).a, result);
});

test('timing uses nearest-rank p95 without reordering the rolling sample window', () => {
  const values = [1000, ...Array.from({ length: 19 }, (_, i) => i + 1)];
  assert.equal(percentile95(values), 19);
  assert.equal(values[0], 1000);
  assert.equal(percentile95([37]), 37);
});
