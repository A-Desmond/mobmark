import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMetroStack, symbolicateMetroFrames } from '../dist/inspector/metro-symbolication.js';
import { symbolicateInspectorSource } from '../dist/inspector/source-runtime.js';

test('parses Hermes source, bytecode, and JavaScript stack locations', () => {
  assert.deepEqual(
    parseMetroStack(
      [
        '    at View (http://localhost:8081/index.bundle?platform=ios:301:12)',
        '    at render (address at http://localhost:8081/index.bundle?platform=ios:201:42)',
        'render@http://localhost:8081/index.bundle?platform=ios:101:8',
        '    at native (native)',
      ].join('\n'),
    ),
    [
      {
        file: 'http://localhost:8081/index.bundle?platform=ios',
        lineNumber: 301,
        column: 11,
        methodName: 'View',
      },
      {
        file: 'http://localhost:8081/index.bundle?platform=ios',
        lineNumber: 201,
        column: 42,
        methodName: 'render',
      },
      {
        file: 'http://localhost:8081/index.bundle?platform=ios',
        lineNumber: 101,
        column: 7,
        methodName: 'render',
      },
    ],
  );
});

test('symbolicates through the bundle Metro server without React Native deep imports', async () => {
  const originalFetch = globalThis.fetch;
  let requested;
  globalThis.fetch = async (url, options) => {
    requested = { url, options };
    return {
      ok: true,
      json: async () => ({
        stack: [
          {
            file: '/project/apps/mobile/Home.tsx',
            lineNumber: 17,
            column: 5,
          },
        ],
      }),
    };
  };
  try {
    const source = await symbolicateInspectorSource({
      closestInstance: {
        _debugStack: '    at View (http://localhost:8081/index.bundle?platform=ios:301:12)',
      },
    });
    assert.deepEqual(source, {
      file: 'apps/mobile/Home.tsx',
      line: 17,
      column: 6,
      kind: 'call-site',
    });
    assert.equal(requested.url, 'http://localhost:8081/symbolicate');
    assert.equal(requested.options.method, 'POST');
    assert.equal(JSON.parse(requested.options.body).stack[0].column, 11);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('does not call Metro when a bundle URL is unavailable', async () => {
  await assert.rejects(symbolicateMetroFrames([]), /Metro bundle URL unavailable/);
});
