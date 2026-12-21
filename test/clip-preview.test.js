import assert from 'node:assert/strict';
import test from 'node:test';
import { playbackBounds, starterProject } from '../public/audio.js';
import { songPreviewPath, waveformSegment } from '../public/clip-preview.js';
import { notesAt, upgradeProject, writeHit } from '../public/song.js';

test('note artwork follows the sample trim, reverse, and loop boundaries', () => {
  const sample = { rate: 4, channels: [Float32Array.of(1, 1, .1, .9)] };
  const peaks = sample.channels[0];
  const settings = { start: .5, end: 1, pitch: 0 };
  const bounds = playbackBounds(sample, settings);
  const wave = (config, result, from, to) => waveformSegment(peaks, 1, config, result, from, to);
  assert.equal(wave(settings, bounds, .5, .75), ''); // One-shot sample already ended.
  assert.match(wave(settings, bounds, 0, .25), /^M0\.5 14\.7V17\.3/); // Quiet half, past the trim.
  const reverse = { ...settings, reverse: true };
  assert.match(wave(reverse, playbackBounds(sample, reverse), 0, .25), /^M0\.5 4\.3V27\.7/);
  const loop = { ...settings, loop: true, gate: 1 };
  assert.equal(wave(loop, playbackBounds(sample, loop), .5, .75), wave(settings, bounds, 0, .25));
});

test('Song artwork shows relative pitches and only plays the pattern bars and pads assigned to the clip', () => {
  const project = upgradeProject(starterProject());
  project.swing = 0;
  project.patternLengths[1] = 2;
  project.song[0].fill(1, 8, 11);
  writeHit(project, 1, 0, 0, true, 0);
  writeHit(project, 1, 4, 0, true, 1); // Only audible in the neighboring lane.
  notesAt(project, 1, 6, 1).push({ pad: 2, key: 54, velocity: 74, ticks: 3 });
  notesAt(project, 1, 12, 1).push({ pad: 3, key: 62, velocity: 81, ticks: 6 });
  const pair = songPreviewPath(project, 0, 8, 2, 1);
  assert.deepEqual(pair, { viewWidth: 96, path: 'M0.00 75.0H1.00M54.00 65.0H57.00M60.00 7.0H66.00' });
  assert.deepEqual(songPreviewPath(project, 0, 9, 1, 1), { viewWidth: 48, path: 'M6.00 65.0H9.00M12.00 7.0H18.00' });
  assert.deepEqual(songPreviewPath(project, 0, 10, 1, 1), { viewWidth: 48, path: 'M0.00 18.0H1.00' });
});

test('trimmed Song artwork removes silent trailing beats, but keeps timing and note tails', () => {
  const project = upgradeProject(starterProject());
  project.swing = 0;
  project.patternLengths[1] = 2;
  project.song[0].fill(1, 8, 10);
  assert.equal(songPreviewPath(project, 0, 8, 2, 1, true).viewWidth, 0);
  notesAt(project, 1, 9, 0).push({ pad: 0, key: 60, velocity: 80, ticks: 10 });
  assert.deepEqual(songPreviewPath(project, 0, 8, 2, 1, true), {
    viewWidth: 24, path: 'M9.00 38.0H19.00',
  });
  assert.deepEqual(project.song[0].slice(8, 10), [1, 1]);
});
