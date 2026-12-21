import assert from 'node:assert/strict';
import test from 'node:test';
import { distributedHits, layerSample, playsHit, sliceSchedule } from '../public/creative.js';
import { eachEvent, enableExtraPatterns, songEndTick, upgradeProject, writeHit, notesAt } from '../public/song.js';
import { starterProject } from '../public/audio.js';
import { writeProjectFile, readProjectFile } from '../public/project-file.js';
import { audioEvents } from '../public/export-formats.js';
import { setStepGroove } from '../public/step-groove.js';

test('row repeats keep later notes and a Song clip ends on its saved beat', () => {
  const project = upgradeProject(starterProject());
  project.active = 1;
  project.patternLengths[1] = 3;
  writeHit(project, 1, 0, 0, true);
  writeHit(project, 1, 0, 6, true, 1);
  project.rowBars = { '1:0': 1 };
  project.song[0].fill(1, 0, 2);
  project.songCuts = { '0:0': 5 };
  const hits = [];
  const end = audioEvents(project, true, (pad, note, bar, tick) => hits.push([pad, bar, tick]));
  assert.equal(end, 60);
  assert.deepEqual(hits, [[0, 0, 0], [0, 1, 0]]);
  delete project.rowBars;
  const restored = [];
  eachEvent(project, 1, 0, (pad) => restored.push(pad), 6);
  assert.deepEqual(restored, [0]);
});

test('an exported clip truncates a long note and starts later adjacent clips independently', () => {
  const project = upgradeProject(starterProject());
  project.song[0].fill(1, 0, 2);
  project.songCuts = { '0:0': 1, '0:1': 2 };
  notesAt(project, 1, 6).push({ pad: 0, key: 60, velocity: 95, ticks: 35 });
  const lengths = [];
  audioEvents(project, true, (pad, note, bar) => lengths.push([bar, note.ticks]));
  assert.equal(songEndTick(project), 72);
  assert.deepEqual(lengths, [[0, 6], [1, 18]]);
});

test('rare hits vary across repeats, while chance zero is omitted from an audible export pass', () => {
  const results = new Set(Array.from({ length: 20 }, (_, pass) => playsHit({ chance: 50 }, 0, 0, 2, pass)));
  assert.equal(results.size, 2);
  const project = upgradeProject(starterProject());
  project.active = 1;
  writeHit(project, 1, 2, 0, true);
  setStepGroove(project, 1, 0, 0, 2, 0, 3, 100, 0, 0, false, { chance: 0 });
  const notes = [];
  audioEvents(project, false, (...hit) => notes.push(hit), true);
  assert.deepEqual(notes, []);
});

test('creative options round-trip with pattern H, layer sources, slice timing and clip length', async () => {
  const project = upgradeProject(starterProject());
  enableExtraPatterns(project);
  project.active = 7;
  project.samples[1] = { name: 'Recorded loop', rate: 8000, channels: [new Float32Array(800)], loopSlices: { bpm: 120, bounds: [0, .2, 1] } };
  project.settings[1].layers = [2, 3];
  project.settings[1].layerMode = 'velocity';
  project.xyAutomation = { '7:0:0': [25, 85] };
  project.rowBars = { '7:1': 1 };
  project.song[0][0] = 7;
  project.songCuts = { '0:0': 1 };
  writeHit(project, 7, 1, 0, true);
  setStepGroove(project, 7, 0, 0, 1, 0, 3, 90, 0, 0, false, { chance: 30, cutoff: 200, pan: -50, sliceIndex: 2 });
  const file = await writeProjectFile(project).arrayBuffer();
  assert.equal(new Uint8Array(file)[4], 7);
  assert.deepEqual(readProjectFile(file), project);
});

test('slice playback follows tempo but addressed slices start immediately; layers fall back to the loaded sound', () => {
  const sample = { rate: 10, channels: [new Float32Array(10)], loopSlices: { bpm: 120, bounds: [0, .25, 1] } };
  assert.equal(sliceSchedule(sample, 60)[1].at, .5);
  assert.equal(sliceSchedule(sample, 60, 2)[0].at, 0);
  assert.equal(layerSample({ layers: [2, 3], layerMode: 'round' }, 100, 3, (n) => n === 2 ? 'alternate' : null, 'main'), 'alternate');
  assert.equal(layerSample({ layers: [2], layerMode: 'velocity' }, 20, 0, () => 'alternate', 'main'), 'main');
  assert.deepEqual(distributedHits(8, 3, 1).flatMap((on, i) => on ? [i] : []), [1, 4, 7]);
});
