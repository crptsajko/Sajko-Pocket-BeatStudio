import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectHistory } from '../public/project-history.js';
import { makeProject } from '../public/project-menu.js';

test('history restores project edits, samples and marker state while preserving navigation', () => {
  const sampleA = { channels: [new Float32Array([.1, .2])] };
  const sampleB = { channels: [new Float32Array([.3, .4])] };
  const project = { name: 'Beat', bank: 0, active: 0, patterns: [[0]], samples: { 0: sampleA } };
  const history = createProjectHistory(project);
  let markers = [];
  history.setAuxReader(() => markers.map(({ slot, sample, cuts }) => ({ slot, sample, cuts: [...cuts] })));
  markers = [{ slot: 0, sample: sampleA, cuts: [.2, .4] }];
  history.capture();
  project.patterns[0][0] = 1;
  project.samples[0] = sampleB;
  history.capture();
  project.bank = 2;
  project.active = 1;
  assert.equal(history.restore(-1), true);
  assert.equal(project.patterns[0][0], 0);
  assert.equal(project.samples[0], sampleA);
  assert.deepEqual(history.aux()[0].cuts, [.2, .4]);
  assert.equal(project.bank, 2);
  assert.equal(project.active, 1);
  assert.equal(history.restore(-1), true);
  assert.deepEqual(history.aux(), []);
  assert.equal(history.restore(1), true);
  assert.deepEqual(history.aux()[0].cuts, [.2, .4]);
  assert.equal(history.restore(1), true);
  assert.equal(project.samples[0], sampleB);
});

test('history groups a gesture and clears redo on a new edit', () => {
  const project = { samples: {}, bpm: 90 };
  const history = createProjectHistory(project);
  const gesture = {};
  project.bpm = 95; history.capture(gesture);
  project.bpm = 100; history.capture(gesture);
  assert.equal(history.restore(-1), true);
  assert.equal(project.bpm, 90);
  assert.equal(history.restore(1), true);
  assert.equal(project.bpm, 100);
  history.restore(-1);
  project.bpm = 120; history.capture();
  assert.equal(history.canRedo(), false);
});

test('history bounds retained sample buffers without copying them', () => {
  const first = { channels: [new Float32Array(16)] };
  const project = { samples: { 0: first }, name: 'one' };
  const history = createProjectHistory(project, { maxAudioBytes: 200 });
  for (let i = 0; i < 4; i++) {
    project.samples[0] = { channels: [new Float32Array(16)] };
    project.name = String(i);
    history.capture();
  }
  let count = 0;
  while (history.restore(-1)) count++;
  assert.equal(count, 2);
  assert.notEqual(project.samples[0], first);
});

test('undo restores trimmed working sample and redo removes it without touching the pad samples', () => {
  const project = makeProject();
  const history = createProjectHistory(project);
  const sound = { name: 'Working sample', rate: 48000, channels: [Float32Array.of(.1, .2)] };
  project.draft = { sample: sound, settings: { ...project.settings[0], start: .25 } };
  assert.equal(history.capture(), true);
  delete project.draft;
  assert.equal(history.capture(), true);
  assert.equal(history.restore(-1), true);
  assert.equal(project.draft.sample, sound);
  assert.equal(project.draft.settings.start, .25);
  assert.deepEqual(project.samples, {});
  assert.equal(history.restore(1), true);
  assert.equal(project.draft, undefined);
});
