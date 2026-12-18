import test from 'node:test';
import assert from 'node:assert/strict';
import { playbackBounds } from '../public/audio.js';
import { makeProject, templates } from '../public/project-menu.js';
import { readProjectFile, writeProjectFile } from '../public/project-file.js';
import { editSliceNote, freeSlicePads } from '../public/slice-roll.js';
import { copyPattern, eachEvent, hasHit, notesAt, noteSettings, upgradeProject, writeHit } from '../public/song.js';

test('finding space for cuts preserves existing samples, original pad and notes in hidden bars and grids', () => {
  const project = upgradeProject(makeProject(templates[0]));
  writeHit(project, 2, 16, 4, true, 3);
  notesAt(project, 1, 6, 2).push({ pad: 17, key: 60, velocity: 90, ticks: 3 });
  const hasSound = (pad) => pad < 16 || pad === 18;
  assert.deepEqual(freeSlicePads(project, 1, 19, hasSound, 13), [
    20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
  ]);
  assert.deepEqual(freeSlicePads(project, 1, 19, hasSound, 45), []);
});

test('slice notes move and resize independently, coexist with drums, and survive copy and project export', async () => {
  const project = upgradeProject(makeProject(templates[0]));
  project.bpm = 120;
  project.samples[16] = { name: 'Keys / 01', rate: 8000, channels: [new Float32Array(1000)],
    slice: { group: 'test-cuts', name: 'Keys', index: 0 } };
  const pitched = { pad: 16, key: 60, ticks: 4, velocity: 80 };
  notesAt(project, 0, 0).push(pitched);
  const context = { pattern: 0, bar: 0, pad: 16 };
  editSliceNote(project, { ...context, tick: 3, length: 5, pitch: 0, velocity: 50 });
  const note = editSliceNote(project, { ...context, tick: 0, from: 3, length: 17, pitch: 2, velocity: 75 });
  assert.deepEqual(notesAt(project, 0, 0), [pitched, note]);
  assert.deepEqual(notesAt(project, 0, 3), []);
  assert.equal(note.ticks, 17);
  assert.equal(note.key, 62);
  assert.equal(hasHit(project, 0, 0, 0), true);
  editSliceNote(project, { ...context, tick: 3, length: 8, pitch: 0, velocity: 90 });
  assert.equal(editSliceNote(project, { ...context, from: 0, tick: 3, length: 1, pitch: 0, velocity: 85 }), null);
  assert.deepEqual(notesAt(project, 0, 0), [pitched, note]);

  copyPattern(project, 0, 1);
  project.song[0][0] = project.song[4][0] = 1;
  const reopened = readProjectFile(await writeProjectFile(project).arrayBuffer());
  assert.deepEqual(reopened.samples[16].slice, project.samples[16].slice);
  const played = [];
  eachEvent(reopened, 0, 0, (pad, event) => played.push([pad, event]));
  assert.deepEqual(played, [[0, null], [16, pitched], [16, note]]);
  const settings = noteSettings(reopened.settings[16], note, 120);
  const bounds = playbackBounds(reopened.samples[16], settings);
  assert.equal(bounds.seconds, 17 / 24);
  assert.equal(bounds.looping, true);
  const short = playbackBounds(reopened.samples[16], noteSettings(reopened.settings[16], { ...note, ticks: 1 }, 120));
  assert.equal(short.seconds, 1 / 24);
  assert.equal(short.looping, false);
});
