import assert from 'node:assert/strict';
import test from 'node:test';
import { toMarkdown } from '../dist/export/markdown.js';
import * as publicApi from '../dist/index.js';
import {
  normalizeInspectorData,
  normalizeSource,
  sourceFromInspectorData,
} from '../dist/inspector/normalize.js';
import { clampPoint, containsPoint, isBounds } from '../dist/shared/geometry.js';
import { deleteAnnotation, saveAnnotation } from '../dist/state/annotations.js';
import { transition } from '../dist/state/session.js';

const component = { name: 'Send*Button', bounds: { x: 10, y: 20, width: 100, height: 40 } };
const annotation = {
  id: 'a',
  createdAt: '2026-11-28T00:00:00Z',
  component,
  feedback: '  Increase height  ',
};

test('geometry validates finite positive bounds and clamps within viewport', () => {
  assert.equal(isBounds(component.bounds), true);
  assert.equal(isBounds({ x: Number.NaN, y: 0, width: 1, height: 1 }), false);
  assert.deepEqual(
    clampPoint(
      { x: 500, y: -20 },
      {
        x: 10,
        y: 20,
        width: 200,
        height: 100,
      },
      { width: 50, height: 40 },
    ),
    { x: 160, y: 20 },
  );
  assert.equal(containsPoint(component.bounds, { x: 20, y: 30 }), true);
});

test('session rejects stale inspection and invalid transitions', () => {
  const idle = { mode: 'idle' };
  assert.equal(transition(idle, { type: 'SAVED' }), idle);
  const selecting = transition(idle, { type: 'START_SELECTION' });
  const inspecting = transition(selecting, {
    type: 'START_INSPECTION',
    requestId: 2,
  });
  assert.equal(
    transition(inspecting, {
      type: 'INSPECTED',
      requestId: 1,
      component,
    }),
    inspecting,
  );
  assert.equal(
    transition(inspecting, {
      type: 'INSPECTED',
      requestId: 2,
      component,
    }).mode,
    'editing',
  );
  assert.deepEqual(transition(inspecting, { type: 'CANCEL' }), idle);
});

test('annotations trim, update immutably and reject blank feedback', () => {
  assert.throws(() => saveAnnotation([], { ...annotation, feedback: '  ' }), /required/);
  const added = saveAnnotation([], annotation);
  assert.equal(added[0].feedback, 'Increase height');
  const updated = saveAnnotation(added, { ...annotation, feedback: ' New ' });
  assert.equal(updated.length, 1);
  assert.equal(added[0].feedback, 'Increase height');
  assert.equal(deleteAnnotation(updated, 'a').length, 0);
});

test('Markdown escapes metadata without exposing the local screenshot path', () => {
  const output = toMarkdown([
    {
      ...annotation,
      screenshot: {
        uri: 'file:///tmp/a.png',
        mimeType: 'image/png',
      },
    },
  ]);
  assert.match(output, /Send\\\*Button/);
  assert.match(output, /Source: unavailable/);
  assert.doesNotMatch(output, /Context:/);
  assert.match(output, /image bytes are not included/);
  assert.match(output, /Screenshot attached/);
  assert.doesNotMatch(output, /file:\/\/|\/tmp\/a\.png/);
  for (const format of ['compact', 'standard', 'detailed', 'forensic']) {
    const areaOutput = toMarkdown(
      [
        {
          ...annotation,
          component: {
            ...component,
            selectionMode: 'area',
          },
          screenshot: {
            uri: 'file:///tmp/a.png',
            mimeType: 'image/png',
          },
        },
      ],
      format,
    );
    assert.doesNotMatch(areaOutput, /file:\/\/|\/tmp\/a\.png/);
  }
});

test('copy detail levels add only available metadata', () => {
  const item = {
    ...annotation,
    component: {
      ...component,
      source: {
        file: 'src/App.tsx',
        line: 7,
        column: 3,
        kind: 'call-site',
      },
      hierarchy: ['App', 'Panel', 'SendButton'],
      selectedText: 'Send',
      context: '[before: "Name"] Email * Status',
      styles: { opacity: 0.5 },
    },
  };
  const compact = toMarkdown([item], 'compact');
  const standard = toMarkdown([item], 'standard');
  const detailed = toMarkdown([item], 'detailed');
  const forensic = toMarkdown([item], 'forensic');
  assert.doesNotMatch(compact, /Hierarchy:|Bounds:|Styles:/);
  assert.match(standard, /Source: src\/App\.tsx:7:3/);
  assert.match(standard, /Context: \\\[before: "Name"\\\] Email \\\* Status/);
  assert.doesNotMatch(standard, /- File:|- Line:/);
  assert.match(standard, /Hierarchy: App > Panel > SendButton/);
  assert.doesNotMatch(standard, /Bounds:|Styles:/);
  assert.match(detailed, /Bounds: 10, 20; 100 × 40/);
  assert.match(detailed, /Selected text: Send/);
  assert.doesNotMatch(detailed, /Styles:/);
  assert.match(forensic, /Styles: .*opacity/);
  assert.match(forensic, /Annotation ID: a/);
  assert.match(compact, /Context: \\\[before: "Name"\\\]/);
});

test('inspector data is bounded and rejects invalid frames', () => {
  assert.equal(
    normalizeInspectorData({
      frame: {
        left: 0,
        top: 0,
        width: 0,
        height: 3,
      },
    }),
    null,
  );
  const result = normalizeInspectorData({
    frame: { left: 2, top: 3, width: 4, height: 5 },
    hierarchy: [{ name: 'Parent' }, { name: 'Child' }],
    selectedIndex: 1,
    context: '  Nearby email label  ',
  });
  assert.equal(result.name, 'Child');
  assert.deepEqual(result.bounds, { x: 2, y: 3, width: 4, height: 5 });
  assert.equal(result.context, 'Nearby email label');
  assert.equal(
    normalizeInspectorData({
      frame: {
        left: 2,
        top: 3,
        width: 4,
        height: 5,
      },
      hierarchy: [{ name: null }, { name: 'Child' }],
      selectedIndex: 1,
    }).name,
    'Child',
  );
  assert.equal(
    normalizeSource({
      file: '/Users/private/App.tsx',
      line: 2,
    }),
    null,
  );
  assert.deepEqual(normalizeSource({ file: 'src/App.tsx', line: 12 }), {
    file: 'src/App.tsx',
    line: 12,
    kind: 'call-site',
  });
});

test('inspector source uses the selected JSX frame and excludes dependencies', () => {
  const selected = {
    _debugStack: {
      stack:
        'Error: react-stack-top-frame\n    at View (/Users/desmond/project/apps/example/screens/today/TodayScreen.tsx:31:20)\n    at react_stack_bottom_frame',
    },
  };
  const source = sourceFromInspectorData({
    closestInstance: selected,
    componentStack: '    at Wrong (src/Other.tsx:9:1)',
  });
  assert.deepEqual(source, {
    file: 'apps/example/screens/today/TodayScreen.tsx',
    line: 31,
    column: 20,
    kind: 'call-site',
  });
  assert.deepEqual(
    sourceFromInspectorData({
      closestInstance: {
        _debugStack: {
          stack: '    at View (/project/node_modules/react-native/View.js:1:1)',
        },
        _debugOwner: {
          _debugStack: {
            stack: '    at Screen (src/Screen.tsx:44:7)',
          },
        },
      },
      componentStack: '    at Wrong (src/Wrong.tsx:9:1)',
    }),
    {
      file: 'src/Screen.tsx',
      line: 44,
      column: 7,
      kind: 'call-site',
      via: 'parent',
    },
  );
  assert.deepEqual(
    sourceFromInspectorData({
      closestInstance: {
        _debugStack: {
          stack:
            '    at Library (/project/node_modules/ui-lib/Button.tsx:3:1)\n    at App (src/App.tsx:20:1)',
        },
      },
    }),
    {
      file: 'src/App.tsx',
      line: 20,
      column: 1,
      kind: 'call-site',
    },
  );
});

test('core entry imports without React Native and source paths never point into dependencies', () => {
  assert.equal(typeof publicApi.toMarkdown, 'function');
  assert.equal('MobmarkProvider' in publicApi, false);
  assert.equal(
    sourceFromInspectorData({
      closestInstance: {
        _debugSource: {
          fileName: '/project/node_modules/ui/src/Button.tsx',
          lineNumber: 4,
        },
      },
    }),
    null,
  );
  assert.equal(
    sourceFromInspectorData({
      closestInstance: {
        _debugSource: {
          fileName: 'C:\\project\\node_modules\\ui\\src\\Button.tsx',
          lineNumber: 4,
        },
      },
    }),
    null,
  );
  assert.deepEqual(
    sourceFromInspectorData({
      closestInstance: {
        _debugSource: {
          fileName: '/project/apps/mobile/src/screens/Home.tsx',
          lineNumber: 8,
        },
      },
    }),
    {
      file: 'apps/mobile/src/screens/Home.tsx',
      line: 8,
      kind: 'call-site',
    },
  );
  assert.deepEqual(
    sourceFromInspectorData({
      closestInstance: {
        _debugSource: {
          fileName: '/project/packages/ui/src/Button.tsx',
          lineNumber: 6,
        },
      },
    }),
    {
      file: 'packages/ui/src/Button.tsx',
      line: 6,
      kind: 'call-site',
    },
  );
  assert.deepEqual(
    sourceFromInspectorData({
      closestInstance: {
        _debugSource: {
          fileName: '../../apps/mobile/src/screens/Home.tsx',
          lineNumber: 9,
        },
      },
    }),
    {
      file: 'apps/mobile/src/screens/Home.tsx',
      line: 9,
      kind: 'call-site',
    },
  );
});
