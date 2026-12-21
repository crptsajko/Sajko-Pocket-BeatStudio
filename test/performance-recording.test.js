import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFreeRecording, createNoteRecorder, recordingTarget } from '../public/performance-recording.js';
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

test('ending a take preserves held notes across bars and does not lengthen a replacement', () => {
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
  assert.deepEqual(notesAt(project, 0, 45).map(({ ticks, oneShot }) => [ticks, oneShot]), [[12, undefined], [3, true]]);
  time = 1000;
  recorder.release('first');
  assert.equal(notesAt(project, 0, 45)[0].ticks, 12);
});

test('silent take starts at the first hit, captures later bars, and can preserve free timing', () => {
  const project = upgradeProject(makeProject());
  Object.assign(project, { bpm: 240, meter: '2/4' });
  const take = createFreeRecording(project, 0, 1);
  assert.deepEqual(take.position(11000, true), { bar: 1, tick: 0, time: 0 });
  const free = take.position(11049, false);
  assert.equal(free.tick, 0);
  assert.ok(Math.abs(free.delay - 2.352) < 1e-9);
  assert.equal(take.position(11049, true).tick, 3);
  assert.equal(take.position(41001, true).bar, 61);
  assert.equal(take.position(42500, true), null);
  const nextBar = createFreeRecording(project, 0, 0);
  nextBar.position(1000, true);
  assert.deepEqual(nextBar.position(1495, true), { bar: 1, tick: 0, time: .5 });
});

test('a 30 second note extends the pattern and remains one playback event', () => {
  const project = upgradeProject(makeProject());
  Object.assign(project, { bpm: 240, meter: '2/4' });
  let time = 0;
  const notes = createNoteRecorder(project, () => {}, () => time);
  notes.press({ target: 'slices', pattern: 0, bar: 0, tick: 0, pad: 2, key: 60, velocity: 100, token: 'hold' });
  time = 30000;
  notes.release('hold');
  assert.equal(project.patternLengths[0], 60);
  assert.equal(notesAt(project, 0, 0)[0].ticks, 1440);
  assert.equal(noteSettings(project.settings[2], notesAt(project, 0, 0)[0], 240).gate, 30);
  assert.equal(notesAt(project, 0, 0, 59).length, 0);
});
