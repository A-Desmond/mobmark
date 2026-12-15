import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectAreaPoints } from '../dist/inspector/area-sampling.js';

const points = [
  { x: 50, y: 50 },
  { x: 10, y: 10 },
  { x: 90, y: 10 },
];
const component = { name: 'View', bounds: { x: 0, y: 0, width: 100, height: 100 } };

test('area inspection stops after the center when it has a source', async () => {
  const visited = [];
  const results = await inspectAreaPoints(async (point) => {
    visited.push(point);
    return {
      ok: true,
      component: {
        ...component,
        source: {
          file: 'src/Card.tsx',
          line: 12,
          kind: 'call-site',
        },
      },
    };
  }, points);
  assert.deepEqual(visited, [points[0]]);
  assert.equal(results.length, 1);
});

test('area inspection samples corners when the center has no source', async () => {
  const visited = [];
  const results = await inspectAreaPoints(async (point) => {
    visited.push(point);
    return {
      ok: true,
      component:
        point === points[1]
          ? {
              ...component,
              source: {
                file: 'src/Card.tsx',
                line: 12,
                kind: 'call-site',
              },
            }
          : component,
    };
  }, points);
  assert.deepEqual(visited, points);
  assert.equal(results.length, points.length);
  assert.equal(results[1].value.component.source.file, 'src/Card.tsx');
});

test('area inspection still samples corners if the center fails', async () => {
  const visited = [];
  const results = await inspectAreaPoints(async (point) => {
    visited.push(point);
    if (point === points[0]) {
      throw new Error('Center view disappeared');
    }
    return { ok: true, component };
  }, points);
  assert.deepEqual(visited, points);
  assert.equal(results[0].status, 'rejected');
  assert.equal(results[1].status, 'fulfilled');
});
