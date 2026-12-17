import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDemoProject } from '../public/demo-project.js';
import { eachEvent, songBars } from '../public/song.js';

test('demo contains an editable, varied song and independent credited piano chops', () => {
  const project = makeDemoProject();
  const second = makeDemoProject();
  assert.equal(project.bpm, 90);
  assert.equal(songBars(project), 16);
  assert.deepEqual(project.patternLengths, [2, 2, 2, 2]);
  assert.ok(project.samples[12].channels[0].some((value) => value !== 0));
  assert.ok(project.samples[8].channels[0].some((value) => value !== 0));
  assert.notEqual(project.samples[8].channels[0], second.samples[8].channels[0]);
  const events = (bar) => {
    const result = [];
    for (let step = 0; step < 16; step++) {
      eachEvent(project, bar, step, (pad, note) => result.push([step, pad, note?.key]), step * 3);
    }
    return result;
  };
  assert.ok(events(0).some(([, pad]) => pad === 8));
  assert.ok(!events(0).some(([, pad]) => pad === 0));
  assert.ok(events(4).some(([, pad]) => pad === 0));
  assert.ok(events(4).some(([, pad]) => pad === 12));
  assert.notDeepEqual(events(5), events(15));
  project.patterns[0][0] = 0;
  assert.notEqual(project.patterns[0][0], second.patterns[0][0]);
});

test('demo project file preserves all piano chops and their source', async () => {
  const { writeProjectFile, readProjectFile } = await import('../public/project-file.js');
  const project = makeDemoProject();
  const reopened = readProjectFile(await writeProjectFile(project).arrayBuffer());
  for (const pad of [8, 9, 10, 11]) {
    assert.equal(reopened.samples[pad].source.license, 'CC0 1.0');
    assert.equal(reopened.samples[pad].source.creator, 'deadrobotmusic');
    assert.equal(reopened.samples[pad].source.url, 'https://freesound.org/people/deadrobotmusic/sounds/572574/');
    assert.deepEqual(reopened.samples[pad].channels, project.samples[pad].channels);
  }
  assert.deepEqual(reopened.song, project.song);
});
