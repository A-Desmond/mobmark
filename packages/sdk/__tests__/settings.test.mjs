import assert from 'node:assert/strict';
import test from 'node:test';
import {
  annotationColors,
  clearAfterConfirmedSend,
  defaultAnnotationSettings,
  normalizeAnnotationSettings,
} from '../dist/state/settings.js';

test('settings preserve the annotation color and shared cleanup choice', () => {
  const saved = normalizeAnnotationSettings({
    color: annotationColors[1],
    clearAfterCopyOrSend: true,
    outputFormat: 'forensic',
  });
  assert.equal(saved.color, annotationColors[1]);
  assert.equal(saved.clearAfterCopyOrSend, true);
  assert.equal(saved.outputFormat, 'forensic');
});

test('settings migration uses defaults for missing or invalid values', () => {
  assert.deepEqual(normalizeAnnotationSettings(undefined), defaultAnnotationSettings);
  assert.deepEqual(
    normalizeAnnotationSettings({
      color: 'not-a-color',
      clearAfterSend: 'true',
      outputFormat: 'unknown',
    }),
    defaultAnnotationSettings,
  );
  assert.equal(
    normalizeAnnotationSettings({
      markerColor: annotationColors[2],
      drawColor: annotationColors[3],
    }).color,
    annotationColors[2],
  );
  assert.equal(
    normalizeAnnotationSettings({
      drawColor: annotationColors[3],
    }).color,
    annotationColors[3],
  );
  assert.equal(normalizeAnnotationSettings({ clearAfterCopy: true }).clearAfterCopyOrSend, true);
  assert.equal(normalizeAnnotationSettings({ clearAfterSend: true }).clearAfterCopyOrSend, true);
  assert.equal(
    normalizeAnnotationSettings({
      clearAfterCopyOrSend: false,
      clearAfterSend: true,
    }).clearAfterCopyOrSend,
    false,
  );
});

test('send cleanup requires a confirmed current revision', () => {
  assert.equal(clearAfterConfirmedSend(defaultAnnotationSettings, 2, 2), false);
  assert.equal(
    clearAfterConfirmedSend(
      {
        ...defaultAnnotationSettings,
        clearAfterCopyOrSend: true,
      },
      1,
      2,
    ),
    false,
  );
  assert.equal(
    clearAfterConfirmedSend(
      {
        ...defaultAnnotationSettings,
        clearAfterCopyOrSend: true,
      },
      2,
      2,
    ),
    true,
  );
});
