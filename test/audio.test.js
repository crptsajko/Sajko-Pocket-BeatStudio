import assert from 'node:assert/strict';
import test from 'node:test';
import { duration, encodeWav, interval, makeKit, nearestStep, starterProject, STEPS } from '../public/audio.js';

test('swing delays the offbeat while preserving the length of a bar', () => {
  for (const bpm of [40, 92, 240]) {
    const swing = 75;
    const times = Array.from({ length: STEPS }, (_, step) => interval(step, bpm, swing));
    assert.ok(times[0] > interval(0, bpm, 0));
    assert.ok(times[1] < interval(1, bpm, 0));
    assert.ok(Math.abs(times.reduce((total, time) => total + time, 0) - 240 / bpm) < 1e-10);
  }
});

test('recording quantizes toward the closest step across the bar boundary', () => {
  const points = [{ step: 15, time: 2.4 }, { step: 0, time: 2.6 }];
  assert.equal(nearestStep(points, 2.42), 15);
  assert.equal(nearestStep(points, 2.57), 0);
});

test('starter kits have 16 audible sounds and editing a project does not affect the next one', () => {
  const kit = makeKit();
  assert.equal(kit.length, 16);
  for (const sample of kit) {
    assert.ok(duration(sample) > .1);
    assert.ok(sample.channels[0].some((value) => Math.abs(value) > .1));
    assert.ok(sample.channels[0].every((value) => value >= -1 && value <= 1));
  }
  const first = starterProject();
  const second = starterProject();
  assert.ok(first.patterns[0].some(Boolean));
  first.patterns[0][0] = 0;
  assert.notEqual(second.patterns[0][0], 0);
  assert.ok(second.patterns.slice(1).every((pattern) => !pattern.some(Boolean)));
});

test('WAV encoding uses PCM headers and interleaves clipped stereo samples', () => {
  const bytes = encodeWav([Float32Array.of(1.5, .5), Float32Array.of(-1.5, 0)], 44100);
  const data = new DataView(bytes);
  assert.equal(Buffer.from(bytes, 0, 4).toString(), 'RIFF');
  assert.equal(Buffer.from(bytes, 8, 4).toString(), 'WAVE');
  assert.equal(data.getUint16(20, true), 1);
  assert.equal(data.getUint16(22, true), 2);
  assert.equal(data.getUint32(24, true), 44100);
  assert.equal(data.getUint16(34, true), 16);
  assert.equal(data.getUint32(40, true), 8);
  assert.deepEqual([44, 46, 48, 50].map((offset) => data.getInt16(offset, true)), [32767, -32768, 16384, 0]);
});

test('sample preview resumes inside the original loop bounds in both directions', async () => {
  const { createPadPlayer } = await import('../public/audio.js');
  const starts = [];
  const sources = [];
  const context = {
    currentTime: 0,
    createBuffer: () => ({ copyToChannel() {}, getChannelData: () => new Float32Array(1000) }),
    createBufferSource: () => {
      const source = { playbackRate: {}, connect() {}, start(...args) { starts.push(args); }, stop() {}, addEventListener() {} };
      sources.push(source);
      return source;
    },
    createGain: () => ({ gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }),
  };
  const player = createPadPlayer(context, { audible: () => true, pad: () => ({}) });
  const sample = { rate: 100, channels: [new Float32Array(1000)] };
  const settings = { start: .2, end: .8, previewStart: .5, pitch: 0, volume: 100, pan: 0 };
  const forward = player.play(0, sample, settings, null, 120, 0, true);
  assert.deepEqual(starts[0], [0, 5]);
  assert.equal(sources[0].loopStart, 2);
  assert.equal(sources[0].loopEnd, 8);
  assert.ok(Math.abs(forward.progress(4) - .3) < 1e-9);
  const reverse = player.play(0, sample, { ...settings, reverse: true }, null, 120, 0, true);
  assert.deepEqual(starts[1], [0, 5]);
  assert.ok(Math.abs(reverse.progress(4) - .7) < 1e-9);
  player.play(0, sample, settings, null, 120, 0, false);
  assert.deepEqual(starts[2].slice(0, 2), [0, 5]);
  assert.ok(Math.abs(starts[2][2] - 3) < 1e-9);
});
