import test from 'node:test';
import assert from 'node:assert/strict';
import { progressionNotes, renderTone } from '../public/synth.js';
import { stereoMetrics } from '../public/mix-analyzer.js';
import { crossfadeGains, deckSpeed } from '../public/scratch-desk.js';

test('progressions use diatonic chords in the selected key and octave', () => {
  assert.deepEqual(progressionNotes(0, 'major', 'pop', 4),
    [[60, 64, 67], [67, 71, 74], [69, 72, 76], [65, 69, 72]]);
  assert.deepEqual(progressionNotes(2, 'minor', 'soul', 3),
    [[52, 55, 58], [57, 60, 64], [50, 53, 57], [58, 62, 65]]);
});

test('a synth sample is pitched, bounded and fades at the edges', () => {
  const tone = renderTone({ shape: 'sine', cutoff: 2000, attack: .01, decay: .3, sustain: .6 }, 69, .5);
  const [data] = tone.channels;
  assert.equal(data.length, tone.rate / 2);
  assert.ok(Math.abs(data[0]) < 1e-7 && Math.abs(data.at(-1)) < 1e-7);
  assert.ok(data.every((x) => Number.isFinite(x) && Math.abs(x) <= .68));
  const portion = data.subarray(tone.rate / 10, tone.rate / 5);
  const periods = portion.reduce((n, value, i) => n + Number(i > 0 && value > 0 && portion[i - 1] <= 0), 0);
  assert.ok(Math.abs(periods - 44) <= 1);
});

test('stereo analysis distinguishes silence, mono and reversed phase', () => {
  assert.deepEqual(stereoMetrics([0, 0], [0, 0]), { peakL: 0, peakR: 0, correlation: null });
  assert.equal(stereoMetrics([1, -1], [1, -1]).correlation, 1);
  assert.deepEqual(stereoMetrics([.25, -.25], [-.5, .5]), { peakL: .25, peakR: .5, correlation: -1 });
  assert.equal(stereoMetrics([1, -1], [0, 0]).correlation, null);
});

test('deck sync matches tempo and crossfader maintains power across its range', () => {
  assert.equal(deckSpeed(80, 120, true), 1.5);
  assert.equal(deckSpeed(80, 120, false), 1);
  assert.ok(crossfadeGains(1)[0] < 1e-12 && crossfadeGains(-1)[1] < 1e-12);
  for (const position of [-1, -.6, 0, .6, 1]) {
    const [a, b] = crossfadeGains(position);
    assert.ok(Math.abs(a * a + b * b - 1) < 1e-12);
  }
});
