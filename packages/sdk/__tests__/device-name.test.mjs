import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceName } from '../dist/shared/device-name.js';

test('labels iOS devices by idiom and system version', () => {
  assert.equal(
    deviceName('ios', { interfaceIdiom: 'phone', osVersion: '19.1' }),
    'iPhone · iOS 19.1',
  );
  assert.equal(deviceName('ios', { interfaceIdiom: 'pad', osVersion: '19.1' }), 'iPad · iOS 19.1');
  assert.equal(deviceName('ios', undefined), 'iPhone');
});

test('labels Android devices by manufacturer, model and release', () => {
  assert.equal(
    deviceName('android', { Manufacturer: 'samsung', Model: 'SM-S921B', Release: '15' }),
    'samsung SM-S921B · Android 15',
  );
  // Avoid "Google Google Pixel 8" when the model already names the manufacturer.
  assert.equal(
    deviceName('android', { Manufacturer: 'Google', Model: 'google Pixel 8', Release: 16 }),
    'google Pixel 8 · Android 16',
  );
  assert.equal(deviceName('android', {}), 'Android device');
});

test('falls back for other platforms and stays within the server limit', () => {
  assert.equal(deviceName('web', {}), 'web device');
  assert.equal(deviceName('', null), 'Mobile device');
  assert.equal(deviceName('android', { Model: 'x'.repeat(300) }).length, 100);
});
