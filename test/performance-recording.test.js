import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNoteRecorder, recordingTarget } from '../public/performance-recording.js';
import { makeProject } from '../public/project-menu.js';
import { eachEvent, notesAt, noteSettings, upgradeProject } from '../public/song.js';

test('Auto retains pad, 16 Levels and MIDI routes while an explicit destination takes precedence', () => {
  assert.equal(recordingTarget('auto', 'pads'), 'steps');
  for (const input of ['levels', 'midi-pads', 'piano']) assert.equal(recordingTarget('auto', input), 'piano');
  assert.equal(recordingTarget('auto', 'slices'), 'slices');
  assert.equal(recordingTarget('slices', 'midi-pads'), 'slices');
  assert.equal(recordingTarget('steps', 'piano'), 'steps');
});

test('recorded notes keep separate roll data and play at the recorded tick in later bars', () => {
  const project = upgradeProject(makeProject());
  project.bpm = 120;
  project.grid = 'triplet';
  project.patternLengths[0] = 2;
  let time = 0;
  const recorder = createNoteRecorder(project, () => {}, () => time);
  const input = { pattern: 0, bar: 1, tick: 4, pad: 1, key: 67, velocity: 73 };
  recorder.press({ ...input, target: 'piano', token: 'a' });
  recorder.press({ ...input, target: 'slices', token: 'b' });
  time = 250;
  recorder.release('a');
  time = 400;
  recorder.release('b');
  const heard = [];
  eachEvent(project, -1, 0, (_pad, note) => heard.push(note), 4, 1);
  assert.deepEqual(heard, [
    { pad: 1, key: 67, velocity: 73, ticks: 6 },
    { pad: 1, key: 60, velocity: 73, ticks: 10, sliceRoll: true },
  ]);
  assert.equal(noteSettings(project.settings[1], heard[0], 120).gate, .25);
  assert.equal(noteSettings(project.settings[1], heard[1], 120).loop, true);
});

test('ending a take fixes held lengths at the bar boundary and does not lengthen a replacement', () => {
  const project = upgradeProject(makeProject());
  project.bpm = 120;
  let time = 0;
  const recorder = createNoteRecorder(project, () => {}, () => time);
  const input = { target: 'piano', pattern: 0, bar: 0, tick: 45, pad: 1, key: 60, velocity: 85 };
  recorder.press({ ...input, token: 'first' });
  recorder.press({ ...input, token: 'replacement', key: 61 });
  recorder.press({ ...input, key: 61, oneShot: true });
  time = 500;
  recorder.finish();
  assert.deepEqual(notesAt(project, 0, 45).map(({ ticks, oneShot }) => [ticks, oneShot]), [[3, undefined], [3, true]]);
  time = 1000;
  recorder.release('first');
  assert.equal(notesAt(project, 0, 45)[0].ticks, 3);
});
