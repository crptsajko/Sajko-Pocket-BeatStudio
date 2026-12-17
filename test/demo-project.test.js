import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDemoProject } from '../public/demo-project.js';
import { eachEvent, songBars } from '../public/song.js';

test('demo contains an editable, varied song and independent original samples', () => {
  const project = makeDemoProject();
  const second = makeDemoProject();
  assert.equal(project.bpm, 90);
  assert.equal(songBars(project), 16);
  assert.deepEqual(project.patternLengths, [2, 2, 2, 2]);
  assert.ok(project.samples[12].channels[0].some((value) => value !== 0));
  assert.ok(project.samples[13].channels[0].some((value) => value !== 0));
  assert.notEqual(project.samples[13].channels[0], second.samples[13].channels[0]);
  const events = (bar) => {
    const result = [];
    for (let step = 0; step < 16; step++) {
      eachEvent(project, bar, step, (pad, note) => result.push([step, pad, note?.key]), step * 3);
    }
    return result;
  };
  assert.ok(events(0).some(([, pad]) => pad === 13));
  assert.ok(!events(0).some(([, pad]) => pad === 0));
  assert.ok(events(4).some(([, pad]) => pad === 0));
  assert.ok(events(4).some(([, pad]) => pad === 12));
  assert.notDeepEqual(events(5), events(15));
  project.patterns[0][0] = 0;
  assert.notEqual(project.patterns[0][0], second.patterns[0][0]);
});
