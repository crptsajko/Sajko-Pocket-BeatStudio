import test from 'node:test';
import assert from 'node:assert/strict';
import { scaledSize } from '../public/sequence-zoom.js';

test('pinch scales both dimensions and clamps them independently', () => {
  assert.deepEqual(scaledSize({ width: 37, row: 38 }, 100, 200), { width: 74, row: 76 });
  assert.deepEqual(scaledSize({ width: 62, row: 50 }, 100, 10), { width: 24, row: 24 });
  assert.deepEqual(scaledSize({ width: 62, row: 50 }, 100, 400), { width: 128, row: 96 });
  assert.deepEqual(scaledSize({ width: 37, row: 35 }, 0, 100), { width: 37, row: 35 });
});
