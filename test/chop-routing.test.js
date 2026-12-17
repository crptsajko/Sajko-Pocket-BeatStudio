import test from 'node:test';
import assert from 'node:assert/strict';
import { sliceDestinations } from '../public/chop-editor.js';
import { padLabel } from '../public/banks.js';

test('all 16 slices fit in another bank and stay in that bank', () => {
  const destinations = sliceDestinations(12, 1, 16, 16);
  assert.equal(destinations.length, 16);
  assert.equal(padLabel(destinations[0]), 'B01');
  assert.equal(padLabel(destinations.at(-1)), 'B16');
  assert.equal(new Set(destinations).size, 16);
});

test('batch routing honors the starting pad, wraps in place and skips the source', () => {
  assert.deepEqual(sliceDestinations(16, 1, 30, 4).map(padLabel), ['B15', 'B16', 'B02', 'B03']);
  assert.equal(sliceDestinations(16, 1, 17, 15).length, 15);
  assert.deepEqual(sliceDestinations(16, 1, 17, 16), []);
  assert.deepEqual(sliceDestinations(12, 1, 0, 4), []);
  assert.deepEqual(sliceDestinations(12, 1, 16, 32), []);
});
