import test from 'node:test';
import assert from 'node:assert/strict';
import { createTapTempo } from '../public/tap-tempo.js';

test('sets BPM after three taps and averages minor timing variation', () => {
  const tap = createTapTempo();
  assert.equal(tap.tap(0).bpm, null);
  assert.equal(tap.tap(505).bpm, null);
  assert.equal(tap.tap(1000).bpm, 120);
  assert.equal(tap.tap(1500).bpm, 120);
});

test('an accidental double tap or a skipped beat does not distort a steady result', () => {
  const tap = createTapTempo();
  tap.tap(0);
  assert.equal(tap.tap(70).ignored, true);
  tap.tap(500);
  assert.equal(tap.tap(1000).bpm, 120);
  assert.equal(tap.tap(2000).bpm, 120);
  assert.equal(tap.tap(2500).bpm, 120);
});

test('a pause starts a new tempo, with values bounded by the input limits', () => {
  const tap = createTapTempo(40, 240);
  [0, 500, 1000].forEach((time) => tap.tap(time));
  assert.equal(tap.tap(3000).taps, 1);
  assert.equal(tap.tap(3220).bpm, null);
  assert.equal(tap.tap(3440).bpm, 240);
  tap.reset();
  tap.tap(5000);
  tap.tap(6610);
  assert.equal(tap.tap(8220).bpm, 40);
});
