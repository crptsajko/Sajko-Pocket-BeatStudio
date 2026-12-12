import assert from 'node:assert/strict';
import test from 'node:test';
import { scrubValue } from '../public/scrub.js';
import { makeProject, templates } from '../public/project-menu.js';

test('scrubbing increases upward and decreases downward one step at a time', () => {
  assert.equal(scrubValue(92, 4, 40, 240), 92);
  assert.equal(scrubValue(92, 15, 40, 240), 95);
  assert.equal(scrubValue(92, -16, 40, 240), 89);
  assert.equal(scrubValue(.35, 7, 0, 1, .01), .36);
});

test('scrubbing stays within each control’s own range', () => {
  assert.equal(scrubValue(238, 100, 40, 240), 240);
  assert.equal(scrubValue(41, -100, 40, 240), 40);
  assert.equal(scrubValue(0, -210, -12, 12), -12);
});

test('new projects start blank and templates create independent kits and patterns', () => {
  const empty = makeProject();
  assert.equal(empty.patterns.flat().some(Boolean), false);
  const project = makeProject(templates[1]);
  assert.equal(project.bpm, 124);
  assert.deepEqual(project.kits, ['house', 'empty', 'empty', 'empty']);
  assert.ok(project.patterns[0][0] & (1 << 12));
  project.patterns[0][0] = 0;
  assert.ok(makeProject(templates[1]).patterns[0][0] & (1 << 12));
});
