import assert from 'node:assert/strict';
import test from 'node:test';
import { interval, starterProject } from '../public/audio.js';
import { rhythmFor, tickTime } from '../public/rhythm.js';
import { eachEvent, hasEvents, hasHit, notesAt, noteSettings, upgradeProject, writeHit } from '../public/song.js';
import { createWaveView, editWave } from '../public/wave-edit.js';

test('meter defines real bar duration and accented pulses, while preserving legacy swing timing', () => {
  for (const [meter, steps, seconds, pulses] of [
    ['2/4', 8, 1, [12, 12]], ['3/4', 12, 1.5, [12, 12, 12]], ['4/4', 16, 2, [12, 12, 12, 12]],
    ['5/4', 20, 2.5, [12, 12, 12, 12, 12]], ['6/8', 12, 1.5, [18, 18]], ['7/8', 14, 1.75, [12, 12, 18]],
  ]) {
    const rhythm = rhythmFor({ meter });
    assert.equal(rhythm.steps.length, steps);
    assert.deepEqual(rhythm.pulses, pulses);
    assert.equal(tickTime(rhythm.ticks, 120, 64), seconds);
  }
  for (let step = 0; step < 16; step++) {
    const delta = tickTime((step + 1) * 3, 115, 49) - tickTime(step * 3, 115, 49);
    assert.ok(Math.abs(delta - interval(step, 115, 49)) < 1e-12);
  }
});

test('triplets coexist with straight events, including shared downbeats, without duplicates', () => {
  const project = upgradeProject(starterProject());
  project.patterns[0].fill(0);
  project.grid = 'triplet';
  assert.equal(rhythmFor(project).steps.length, 12);
  writeHit(project, 0, 0, 0, true);
  writeHit(project, 0, 1, 4, true);
  writeHit(project, 0, 2, 3, true);
  writeHit(project, 0, 3, 42, true);
  notesAt(project, 0, 8).push({ pad: 5, key: 60, velocity: 100, ticks: 4 });
  assert.equal(noteSettings(project.settings[5], notesAt(project, 0, 8)[0], 120).gate, 1 / 6);
  project.grid = 'straight';
  const sounded = [];
  for (const { tick } of rhythmFor(project).events) eachEvent(project, -1, 0, (pad) => sounded.push([tick, pad]), tick);
  assert.deepEqual(sounded, [[0, 0], [3, 2], [4, 1], [8, 5], [42, 3]]);
  project.patterns[0][0] = project.patterns[0][2] = project.tripletPatterns[0][1] = 0;
  notesAt(project, 0, 8).length = 0;
  project.meter = '3/4';
  assert.equal(hasEvents(project, false), false);
  assert.equal(hasHit(project, 0, 3, 42), true);
  project.meter = '4/4';
  assert.equal(hasEvents(project, false), true);
});

test('zoom preserves corresponding sample positions and clamps at both waveform boundaries', () => {
  const view = createWaveView();
  view.fit(.25, .5);
  assert.equal(view.state().zoom, 4);
  assert.equal(view.toFraction(.5), .375);
  assert.equal(view.toView(.375), .5);
  view.scroll(1);
  assert.equal(view.toFraction(1), 1);
  view.zoom(1000);
  assert.equal(view.state().zoom, 64);
  view.reset();
  assert.equal(view.toFraction(.25), .25);
});

test('sample edits keep source metadata and apply only to the requested frames', () => {
  const sample = { rate: 1000, name: 'Example', source: { url: 'example' }, channels: [Float32Array.of(.2, .4, .4, .4, .4, .2)] };
  const cropped = editWave(sample, 1 / 6, 5 / 6, 'crop');
  assert.equal(cropped.channels[0].length, 4);
  assert.equal(cropped.source, sample.source);
  const normalized = editWave(sample, 1 / 6, 5 / 6, 'normalize').channels[0];
  assert.ok(Math.abs(normalized[2] - .95) < 1e-7);
  assert.equal(normalized[0], sample.channels[0][0]);
  const fade = editWave(sample, 1 / 6, 5 / 6, 'fade-out', 3).channels[0];
  assert.equal(fade[4], 0);
  assert.equal(fade[5], sample.channels[0][5]);
  assert.ok(sample.channels[0][4] > .39);
});

test('pinching keeps the original waveform point under the moved midpoint and respects zoom limits', () => {
  const view = createWaveView();
  const anchor = view.toFraction(.6);
  view.pinch(1, 80, 160, anchor, .7);
  assert.equal(view.state().zoom, 2);
  assert.ok(Math.abs(view.toFraction(.7) - anchor) < 1e-9);
  view.pinch(1, 80, 80000, anchor, .7);
  assert.equal(view.state().zoom, 64);
  view.pinch(1, 80, 2, anchor, .2);
  assert.deepEqual(view.state(), { start: 0, span: 1, end: 1, zoom: 1 });
});
