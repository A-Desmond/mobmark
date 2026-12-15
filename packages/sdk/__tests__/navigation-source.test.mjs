import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSource, sourceFromInspectorData, toMarkdown } from '../dist/index.js';
import {
  lookupInspectedSource,
  ReactNativeInspector,
} from '../dist/inspector/react-native-inspector.js';
import { symbolicateInspectorSource } from '../dist/inspector/source-runtime.js';

const file = 'apps/example/app/(tabs)/_layout.tsx';
const location = (line) => ({ fileName: `/project/${file}`, lineNumber: line, columnNumber: 7 });
const tabSource = { file, line: 25, column: 7, kind: 'call-site', via: 'navigation' };
const bundle = (line) =>
  `    at render (http://localhost:8081/index.bundle?platform=ios:${line}:8)`;
const library = '/project/node_modules/expo-router/build/BottomTabItem.js';

function tabFixture() {
  const Screen = () => null;
  const screen = (name, line) => ({
    type: Screen,
    props: { name, options: { title: 'Shared label' } },
    _debugStack: {
      stack: `at TabLayout (/project/${file}:${line}:7)`,
    },
  });
  const screens = [screen('index', 24), screen('completed', 25)];
  const layout = {
    type: { Screen },
    memoizedProps: { children: screens },
    _debugSource: location(14),
  };
  const item = {
    type: function BottomTabItem() {
      /* Preserve the runtime component name. */
    },
    memoizedProps: {
      route: { name: 'completed' },
      focused: false,
    },
    return: layout,
  };
  const closestInstance = {
    _debugSource: { fileName: library, lineNumber: 42 },
    return: item,
    _debugOwner: layout,
  };
  return { data: { closestInstance }, item, layout, screens };
}

test('a library tab button resolves to the tapped, inactive tab declaration', async () => {
  const { data } = tabFixture();
  assert.deepEqual(sourceFromInspectorData(data), tabSource);
  assert.deepEqual(await symbolicateInspectorSource(data), tabSource);
  assert.deepEqual(normalizeSource(tabSource), tabSource);
  for (const format of ['compact', 'standard', 'detailed', 'forensic']) {
    const text = toMarkdown(
      [
        {
          id: 'tab',
          createdAt: '2026-12-12T00:00:00Z',
          component: {
            name: 'Pressable',
            source: tabSource,
            bounds: {
              x: 0,
              y: 0,
              width: 30,
              height: 10,
            },
          },
          feedback: 'Update',
        },
      ],
      format,
    );
    assert.match(text, /Source type: Tab configuration/);
    assert.match(text, /layout\.tsx:25:7/);
  }
});

test('uses the closest parent for a custom tab bar and prefers a direct source over either fallback', async () => {
  const { data, item } = tabFixture();
  const parent = {
    fileName: '/project/src/components/CustomTab.tsx',
    lineNumber: 15,
  };
  data.closestInstance.return = { _debugSource: parent, return: item };
  assert.deepEqual(await symbolicateInspectorSource(data), {
    file: 'src/components/CustomTab.tsx',
    line: 15,
    kind: 'call-site',
    via: 'parent',
  });
  data.closestInstance._debugSource = location(30);
  assert.deepEqual(await symbolicateInspectorSource(data), {
    file,
    line: 30,
    column: 7,
    kind: 'call-site',
  });
});

test('never guesses a tab from the label, duplicate routes, or an outer navigator', () => {
  const { data, layout, screens } = tabFixture();
  const outer = { ...layout };
  layout.return = outer;
  for (const children of [
    [screens[0]],
    [screens[1], screens[1]],
    [{ ...screens[1], type: () => null }],
  ]) {
    layout.memoizedProps = { children };
    assert.deepEqual(sourceFromInspectorData(data), {
      file,
      line: 14,
      column: 7,
      kind: 'call-site',
      via: 'parent',
    });
  }
  delete layout._debugSource;
  layout.return = layout;
  data.closestInstance._debugOwner = data.closestInstance;
  assert.equal(sourceFromInspectorData(data), null);
});

test('deep library stacks leave room for a matched tab in one bounded Metro request', async () => {
  const { data, item, screens } = tabFixture();
  screens[1]._debugStack = { stack: bundle(525) };
  let node = item;
  for (let i = 0; i < 22; i++) {
    node = {
      return: node,
      _debugStack: [
        bundle(1),
        bundle(i + 10),
        ...Array.from(
          {
            length: 10,
          },
          (_, j) => bundle(1000 + i * 10 + j),
        ),
      ].join('\n'),
    };
  }
  data.closestInstance.return = node;
  const calls = [];
  const source = await symbolicateInspectorSource(data, undefined, async (frames) => {
    calls.push(frames);
    return {
      stack: frames.map((frame) =>
        frame.lineNumber === 525
          ? {
              file: `/project/${file}`,
              lineNumber: 25,
              column: 6,
            }
          : {
              file: library,
              lineNumber: 1,
            },
      ),
    };
  });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].length <= 48);
  assert.equal(calls[0].filter((frame) => frame.lineNumber === 1).length, 1);
  assert.deepEqual(source, tabSource);
});

test('a Metro call site takes priority over a readable parent, which survives a Metro failure', async () => {
  const data = {
    closestInstance: {
      _debugStack: bundle(10),
      return: { _source: location(14) },
    },
  };
  const actual = await symbolicateInspectorSource(data, undefined, async () => ({
    stack: [{ file: '/project/src/Icon.tsx', lineNumber: 14 }],
  }));
  assert.deepEqual(actual, { file: 'src/Icon.tsx', line: 14, kind: 'call-site' });
  const backup = await symbolicateInspectorSource(data, undefined, async () => {
    throw new Error('offline');
  });
  assert.equal(backup.via, 'parent');
  assert.equal(backup.file, file);
});

test('an alternate owner beyond eight levels can supply a mapped app frame', async () => {
  let node = { _debugStack: bundle(72) };
  for (let i = 0; i < 16; i++) {
    node = { _debugOwner: node, _debugStack: bundle(i + 1) };
  }
  const source = await symbolicateInspectorSource(
    { closestInstance: node },
    undefined,
    async (frames) => ({
      stack: frames.map((frame) =>
        frame.lineNumber === 72
          ? {
              file: '/project/src/Footer.tsx',
              lineNumber: 21,
            }
          : {
              file: library,
              lineNumber: 1,
            },
      ),
    }),
  );
  assert.deepEqual(source, {
    file: 'src/Footer.tsx',
    line: 21,
    kind: 'call-site',
    via: 'parent',
  });
});

test('inspection returns bounds before it reads navigation parents and consumes the lookup once', async (t) => {
  const previous = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  t.after(() => {
    globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = previous;
  });
  const { data, item } = tabFixture();
  let reads = 0;
  Object.defineProperty(data.closestInstance, 'return', {
    get() {
      reads++;
      return item;
    },
  });
  const renderer = {
    rendererConfig: {
      getInspectorDataForViewAtPoint(_root, _x, _y, callback) {
        callback({
          ...data,
          frame: {
            left: 20,
            top: 710,
            width: 80,
            height: 41,
          },
          hierarchy: [
            {
              name: 'BottomTabItem',
            },
            {
              name: 'Pressable',
            },
          ],
        });
      },
    },
  };
  globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map([[1, renderer]]),
  };
  const inspector = new ReactNativeInspector();
  inspector.setHostRoot({ measureInWindow: (callback) => callback(0, 0) });
  const result = await inspector.inspectAtPoint({ x: 35, y: 725 });
  assert.equal(result.component.bounds.y, 710);
  assert.equal(reads, 0);
  assert.deepEqual(await lookupInspectedSource(result), tabSource);
  assert.equal(lookupInspectedSource(result), undefined);
  assert.equal(reads, 1);
});

test('owner-only inspector data matches a tab when rendered ancestors are unavailable', () => {
  const { data, item, layout } = tabFixture();
  delete data.closestInstance.return;
  data.closestInstance._debugOwner = item;
  item._debugOwner = layout;
  assert.deepEqual(sourceFromInspectorData(data), tabSource);
});

test('an unmapped native tab with no React configuration keeps its source unavailable', async () => {
  const data = {
    closestInstance: {
      type: 'RNSTabBarController',
      _debugSource: {
        fileName: library,
        lineNumber: 10,
      },
    },
  };
  assert.equal(await symbolicateInspectorSource(data), null);
});
