import test from 'node:test';
import assert from 'node:assert/strict';
import { clipRange, cutPreview } from '../public/preview-clip.js';

test('preview clip clamps to the source and rejects reversed or inaudibly short selections', () => {
  assert.deepEqual(clipRange(1.5, -.02, 1.501), { start: 0, end: 1.5 });
  assert.equal(clipRange(1.5, .8, .4), null);
  assert.equal(clipRange(1.5, .8, .804), null);
  assert.equal(clipRange(Infinity, 0, 1), null);
  assert.deepEqual(clipRange(1.5, .4, .408), { start: .4, end: .408 });
});

test('loading a marked excerpt copies the exact stereo frames and preserves source attribution', () => {
  const source = { url: 'https://example.org/audio.wav', license: 'CC0' };
  const left = Float32Array.from({ length: 100 }, (_, index) => index / 100);
  const right = left.map((frame) => -frame);
  const sample = { name: 'Tape', channels: [left, right], rate: 1000, source };
  const clip = cutPreview(sample, .011, .029);
  assert.deepEqual(clip.channels, [left.slice(11, 29), right.slice(11, 29)]);
  assert.equal(clip.source, source);
  assert.equal(clip.name, 'Tape');
  assert.equal(sample.channels[0].length, 100);
});
