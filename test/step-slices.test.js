import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProject } from '../public/project-menu.js';
import { eachEvent, hasHit, notesAt, upgradeProject, writeHit } from '../public/song.js';
import { clearStepEvents, stepHasEvent } from '../public/step-slices.js';

test('Steps reflects slice starts without creating duplicate playback events', () => {
  const project = upgradeProject(makeProject());
  const slice = { pad: 2, key: 60, velocity: 85, ticks: 5, sliceRoll: true };
  const piano = { pad: 2, key: 64, velocity: 80, ticks: 3 };
  notesAt(project, 0, 3, 1).push(slice, piano);
  assert.equal(stepHasEvent(project, 0, 1, 2, 3), true);
  assert.equal(stepHasEvent(project, 0, 0, 2, 3), false);
  const played = [];
  eachEvent(project, -1, 0, (pad, note) => played.push({ pad, note }), 3, 1);
  assert.deepEqual(played, [{ pad: 2, note: slice }, { pad: 2, note: piano }]);
  assert.equal(clearStepEvents(project, 0, 1, 2, 3), true);
  assert.deepEqual(notesAt(project, 0, 3, 1), [piano]);
  assert.equal(stepHasEvent(project, 0, 1, 2, 3), false);
});

test('clearing a step removes regular hits and slice notes within the displayed cell', () => {
  const project = upgradeProject(makeProject());
  project.grid = 'triplet'; // step 1 covers ticks 0–3, including straight tick 3
  writeHit(project, 0, 4, 0, true);
  notesAt(project, 0, 3).push({ pad: 4, key: 60, velocity: 90, ticks: 2, sliceRoll: true });
  notesAt(project, 0, 4).push({ pad: 4, key: 60, velocity: 90, ticks: 2, sliceRoll: true });
  assert.equal(stepHasEvent(project, 0, 0, 4, 0), true);
  assert.equal(clearStepEvents(project, 0, 0, 4, 0), true);
  assert.equal(hasHit(project, 0, 4, 0), false);
  assert.equal(notesAt(project, 0, 3).length, 0);
  assert.equal(notesAt(project, 0, 4).length, 1);
  assert.equal(clearStepEvents(project, 0, 0, 4, 0), false);
});
