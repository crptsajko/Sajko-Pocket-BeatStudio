import test from 'node:test';
import assert from 'node:assert/strict';
import { createTakeBuffer, takeRange } from '../public/take-range.js';

test('video timing represents a public seek timestamp and a bounded length', () => {
  assert.deepEqual(takeRange('21', '24.125'), { startMs: 21000, durationMs: 3125 });
  for (const range of [['', '5'], ['2', '1'], ['1.2', '5'], ['3', '3.2'], ['3', '62.001'], ['0', 'Infinity']]) {
    assert.equal(takeRange(...range), null);
  }
});

test('timed stereo capture discards leading silence and keeps exactly the requested number of frames', () => {
  const make = (samples) => samples.map((ch) => Float32Array.from(ch));
  const take = createTakeBuffer(8, 500, 1000);
  assert.equal(take.push(make([[0, 0], [0, 0]]), 2), null);
  assert.equal(take.push(make([[0, .25, 0], [0, .5, 0]]), 3), 'recording');
  assert.equal(take.push(make([[.25, .5, .75], [-.25, -.5, -.75]]), 3), 'ready');
  assert.deepEqual(take.result().map((ch) => [...ch]), [[.25, 0, .25, .5], [.5, 0, -.25, -.5]]);
  const silent = createTakeBuffer(8, 500, 500);
  assert.equal(silent.push([], 4), 'empty');
  assert.equal(silent.result(), undefined);
});
