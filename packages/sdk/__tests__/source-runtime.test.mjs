import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveSourceAtPoint,
  symbolicateInspectorSource,
} from '../dist/inspector/source-runtime.js';

const source = { file: 'apps/mobile/src/app/home.tsx', line: 27, column: 4, kind: 'call-site' };

test('symbolicates a Hermes bundle frame to the project call site', async () => {
  const data = {
    closestInstance: {
      _debugStack: {
        stack: 'at View (http://localhost:8081/index.bundle:301:12)',
      },
    },
  };
  let received;
  const result = await symbolicateInspectorSource(
    data,
    (stack) => [
      {
        file: 'index.bundle',
        lineNumber: 301,
        column: 12,
        methodName: stack,
      },
    ],
    async (frames) => {
      received = frames;
      return {
        stack: [
          {
            file: '/project/node_modules/react-native/View.js',
            lineNumber: 1,
          },
          {
            file: '/project/apps/mobile/src/app/home.tsx',
            lineNumber: 27,
            column: 3,
          },
        ],
      };
    },
  );
  assert.equal(received.length, 1);
  assert.deepEqual(result, source);
});

test('uses a direct source without asking Metro and ignores library-only frames', async () => {
  const direct = await symbolicateInspectorSource(
    {
      source: {
        fileName: 'apps/mobile/src/app/home.tsx',
        lineNumber: 27,
        columnNumber: 4,
      },
    },
    () => {
      throw new Error('Unexpected parse');
    },
    async () => {
      throw new Error('Unexpected symbolication');
    },
  );
  assert.deepEqual(direct, source);
  const library = await symbolicateInspectorSource(
    { closestInstance: { _debugStack: 'bundle stack' } },
    () => [{ file: 'index.bundle', lineNumber: 1 }],
    async () => ({
      stack: [
        {
          file: '/project/node_modules/library/Button.tsx',
          lineNumber: 3,
        },
      ],
    }),
  );
  assert.equal(library, null);
});

test('SDK resolves source at a point even when the host adapter has no path', async () => {
  const original = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  let coordinates;
  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map([
      [
        1,
        {
          rendererConfig: {
            getInspectorDataForViewAtPoint(_root, x, y, callback) {
              coordinates = {
                x,
                y,
              };
              callback({
                hierarchy: [
                  {
                    name: 'View',
                  },
                ],
                closestInstance: {
                  _debugStack: 'bundle stack',
                },
              });
            },
          },
        },
      ],
    ]),
  };
  try {
    const root = {
      measureInWindow(callback) {
        callback(10, 20, 100, 100);
      },
    };
    const result = await resolveSourceAtPoint(
      root,
      { x: 25, y: 50 },
      {
        parseStack: () => [
          {
            file: 'index.bundle',
            lineNumber: 1,
          },
        ],
        symbolicate: async () => ({
          stack: [
            {
              file: '/project/apps/mobile/src/app/home.tsx',
              lineNumber: 27,
              column: 3,
            },
          ],
        }),
      },
    );
    assert.deepEqual(coordinates, { x: 15, y: 30 });
    assert.deepEqual(result, source);
  } finally {
    globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = original;
  }
});

test('waits for an asynchronous inspector result in a grouped Expo Router route', async () => {
  const original = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map([
      [
        1,
        {
          rendererConfig: {
            getInspectorDataForViewAtPoint(_root, _x, _y, callback) {
              queueMicrotask(() =>
                callback({
                  hierarchy: [
                    {
                      name: 'Text',
                    },
                  ],
                  componentStack: 'at Profile (/project/app/(tabs)/profile/[id].tsx:10:2)',
                }),
              );
            },
          },
        },
      ],
    ]),
  };
  try {
    const root = {
      measureInWindow(callback) {
        callback(0, 0);
      },
    };
    const result = await resolveSourceAtPoint(root, {
      x: 1,
      y: 2,
    });
    assert.equal(result?.file, 'app/(tabs)/profile/[id].tsx');
  } finally {
    globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = original;
  }
});

test('retains a selected component in a deep navigation hierarchy', async () => {
  const { normalizeInspectorData } = await import('../dist/index.js');
  const hierarchy = Array.from({ length: 24 }, (_, i) => ({ name: `Level${i}` }));
  const info = normalizeInspectorData({
    hierarchy,
    selectedIndex: 20,
    frame: { left: 0, top: 0, width: 20, height: 30 },
  });
  assert.equal(info.name, 'Level20');
  assert.ok(info.hierarchy.includes('Level20'));
  assert.ok(info.hierarchy.length <= 16);
});
