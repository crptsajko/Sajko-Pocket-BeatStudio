import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeSample, automaticCuts, barCuts, equalCuts, extractSlice, gridCuts, sliceRegions } from '../public/sample-analysis.js';

function beatSample(bpm) {
  const rate = 12000;
  const period = 60 / bpm;
  const length = .1 + period * 8;
  const left = new Float32Array(Math.ceil(length * rate));
  const right = new Float32Array(left.length);
  for (let hit = 0; hit < 8; hit++) {
    const first = Math.round((.07 + hit * period) * rate);
    for (let i = 0; i < rate * .095; i++) {
      const t = i / rate;
      const signal = Math.sin(2 * Math.PI * 175 * t) * Math.exp(-t * 50) * (hit % 2 ? .5 : 1);
      left[first + i] = signal;
      right[first + i] = signal * .7;
    }
  }
  return { channels: [left, right], name: 'Beat', rate, source: { url: 'https://example.com/source', license: 'CC0', creator: 'Example Artist' } };
}

test('tempo estimate follows evenly spaced attacks across a range of tempos', () => {
  for (const tempo of [90, 120, 147]) {
    const { bpm, hits } = analyzeSample(beatSample(tempo));
    assert.ok(bpm && Math.abs(tempo - bpm) <= 2, 'expected around ' + tempo + '; got ' + bpm);
    assert.equal(hits.length, 8);
  }
});

test('a sustained tone or silence does not get assigned a misleading BPM', () => {
  const channels = [Float32Array.from({ length: 18000 }, (_, i) => Math.sin(i * .17) * .6)];
  assert.equal(analyzeSample({ channels, rate: 12000 }).bpm, null);
  channels[0].fill(0);
  assert.deepEqual(analyzeSample({ channels, rate: 12000 }), { bpm: null, hits: [] });
});

test('auto chop uses attacks inside the trim range and materializes independent stereo fragments', () => {
  const sample = beatSample(120);
  const originalLength = sample.channels[0].length;
  const sampleDuration = originalLength / sample.rate;
  const trim = { start: .1, end: .85 };
  const { hits } = analyzeSample(sample);
  const cuts = automaticCuts(hits, trim.start * sampleDuration, trim.end * sampleDuration);
  assert.ok(cuts.length > 1);
  const regions = sliceRegions(sample, trim, [...cuts, sampleDuration + 1]);
  assert.equal(regions.length, cuts.length + 1);
  assert.equal(regions[0].start, trim.start);
  assert.equal(regions[regions.length - 1].end, trim.end);
  const first = extractSlice(sample, regions[0], 0);
  assert.equal(first.name, 'Beat / 01');
  assert.deepEqual(first.source, sample.source);
  assert.equal(first.channels.length, 2);
  assert.ok(first.channels[0].some(Boolean));
  assert.ok(first.channels[0].length < originalLength);
  assert.equal(sample.channels[0].length, originalLength);
});

test('tempo grid cuts are anchored at trim IN and retain up to 32 slices', () => {
  assert.deepEqual(gridCuts(.25, 1.25, 120, 8), [.5, .75, 1]);
  const cuts = gridCuts(0, 2, 120, 32);
  const sample = { rate: 1000, channels: [new Float32Array(2000)] };
  const slices = sliceRegions(sample, { start: 0, end: 1 }, cuts);
  assert.equal(slices.length, 32);
  assert.deepEqual(slices.at(-1), { start: 31 / 32, end: 1 });
});

test('whole-bar loops follow meter while equal slicing ignores the project tempo', () => {
  // In 7/8 at 120 BPM, a two-bar loop is 3.5 seconds.
  assert.deepEqual(barCuts(.25, 10.75, 120, 3.5, 2), [3.75, 7.25]);
  assert.deepEqual(equalCuts(.25, 2.25, 4), [.75, 1.25, 1.75]);
  assert.deepEqual(equalCuts(0, .02, 8), []);
});
