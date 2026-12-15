import assert from 'node:assert/strict';
import test from 'node:test';
import { ReactNativeInspector } from '../dist/inspector/react-native-inspector.js';

test('built-in inspector returns the tapped component and its source', async () => {
  const previousHook = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  const root = { measureInWindow: (callback) => callback(10, 20, 300, 500) };
  let inspectedPoint;
  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map([
      [
        1,
        {
          rendererConfig: {
            getInspectorDataForViewAtPoint(view, x, y, callback) {
              assert.equal(view, root);
              inspectedPoint = {
                x,
                y,
              };
              callback({
                frame: {
                  left: 20,
                  top: 30,
                  width: 100,
                  height: 40,
                },
                hierarchy: [
                  {
                    name: 'App',
                  },
                  {
                    name: 'Text',
                  },
                ],
                selectedIndex: 1,
                props: {
                  children: 'Save',
                  style: {
                    color: '#123456',
                  },
                },
                closestInstance: {
                  _debugSource: {
                    fileName: '/project/src/App.tsx',
                    lineNumber: 12,
                  },
                },
                touchedViewTag: 42,
              });
            },
          },
        },
      ],
    ]),
  };

  try {
    const inspector = new ReactNativeInspector();
    inspector.setHostRoot(root);
    const result = await inspector.inspectAtPoint({
      x: 35,
      y: 55,
    });
    assert.deepEqual(inspectedPoint, { x: 25, y: 35 });
    assert.equal(result.ok, true);
    assert.equal(result.component.name, 'Text');
    assert.equal(result.component.source.file, 'src/App.tsx');
    assert.equal(result.component.selectedText, 'Save');
    assert.deepEqual(result.component.styles, {
      color: '#123456',
    });
    assert.equal(result.captureTarget, 42);
  } finally {
    globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = previousHook;
  }
});

test('built-in inspector reports unavailable when React Native has no inspector hook', async () => {
  const previousHook = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  delete globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  try {
    const inspector = new ReactNativeInspector();
    inspector.setHostRoot({
      measureInWindow: (callback) => callback(0, 0, 100, 100),
    });
    assert.deepEqual(
      await inspector.inspectAtPoint({
        x: 10,
        y: 10,
      }),
      {
        ok: false,
        reason: 'unavailable',
      },
    );
  } finally {
    globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = previousHook;
  }
});
