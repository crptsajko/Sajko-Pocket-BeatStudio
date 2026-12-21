import assert from 'node:assert/strict';
import test from 'node:test';
import { createNoteRecorder } from '../public/performance-recording.js';
import { makeProject } from '../public/project-menu.js';
import { eachEvent, notesAt, upgradeProject, writeHit } from '../public/song.js';
import { hitOffsets, recordedPosition, setStepGroove, stepGroove, stepHitSettings } from '../public/step-groove.js';
import { readProjectFile, writeProjectFile } from '../public/project-file.js';
import { encodeMidi } from '../public/export-formats.js';

test('free recording stays at the performed time across a bar boundary', () => {
  const points = [{ step: 15, bar: 3, time: 2 }, { step: 0, bar: 0, time: 2.125 }];
  assert.equal(recordedPosition(points, 2.1, 120).bar, 0);
  const point = recordedPosition(points, 2.1, 120, false);
  assert.equal(point.bar, 3);
  assert.ok(Math.abs(point.delay - 2.4) < 1e-9);
  assert.equal(recordedPosition(points, 2.125, 120, false).delay, 0);
});

test('step velocity and free timing survive file round trip and reach MIDI and scheduled audio', async () => {
  const project = upgradeProject(makeProject());
  project.bpm = 120;
  writeHit(project, 0, 1, 0, true);
  setStepGroove(project, 0, 0, 0, 1, 0, 1, 42, 2);
  createNoteRecorder(project, () => {}).press({
    target: 'slices', pad: 2, key: 60, velocity: 55, pattern: 0, bar: 0, tick: 3, delay: 1.5,
  });
  const reopened = readProjectFile(await writeProjectFile(project).arrayBuffer());
  const groove = stepGroove(reopened, 0, 0, 0, 1);
  assert.deepEqual(groove, { offset: 0, repeats: 1, velocity: 42, delay: 2 });
  assert.equal(stepHitSettings(reopened.settings[1], groove).hitVelocity, 42);
  assert.equal(reopened.settings[1].hitVelocity, undefined);
  assert.deepEqual(hitOffsets(reopened, 0, groove), [2 / 24]);
  assert.deepEqual(hitOffsets(reopened, 3, undefined, notesAt(reopened, 0, 3)[0]), [1.5 / 24]);
  const events = [];
  eachEvent(reopened, -1, 0, (pad, note, settings) => events.push({ pad, note, settings }), 0);
  assert.deepEqual(events, [{ pad: 1, note: null, settings: groove }]);
  // 2 ticks x 40 MIDI ticks, drum channel 10, pad 2's key, recorded velocity.
  assert.ok(Buffer.from(encodeMidi(reopened, false, () => 'Pad')).includes(Buffer.from([80, 153, 37, 42])));
});
