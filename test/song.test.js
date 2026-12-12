import assert from 'node:assert/strict';
import test from 'node:test';
import { starterProject, duration } from '../public/audio.js';
import { eachEvent, hasEvents, noteSettings, songBars, upgradeProject } from '../public/song.js';
import { createKitLibrary, kits } from '../public/kits.js';
import { youtubeId } from '../public/finder.js';

test('upgrading a legacy project retains pad hits and song clips only play their own lane', () => {
  const project = starterProject();
  const previous = structuredClone(project.patterns);
  upgradeProject(project);
  assert.deepEqual(project.patterns, previous);
  const note = { pad: 13, key: 64, length: 4, velocity: 75 };
  project.notes[1][0].push(note);
  project.song[0][0] = 0;
  project.song[3][2] = 1;
  const events = (bar, step) => {
    const seen = [];
    eachEvent(project, bar, step, (pad, entry) => seen.push([pad, entry]));
    return seen;
  };
  assert.deepEqual(events(0, 0), [[0, null], [2, null]]);
  assert.deepEqual(events(1, 0), []);
  assert.deepEqual(events(2, 0), [[13, note]]);
  assert.equal(songBars(project), 3);
  assert.equal(hasEvents(project, true), true);
});

test('Piano Roll applies pitch, velocity, and a tempo-linked gate without changing pad settings', () => {
  const base = { pitch: -2, volume: 80 };
  assert.deepEqual(noteSettings(base, { key: 72, velocity: 50, length: 4 }, 120), { pitch: 10, volume: 40, gate: .5 });
  assert.deepEqual(base, { pitch: -2, volume: 80 });
});

test('genre kits contain original beats and different one-shot variants', () => {
  const library = createKitLibrary();
  assert.equal(kits.length, 8);
  assert.equal(library.title('factory', 0), 'Kick');
  const jazz = library.sample('jazz', 12);
  assert.equal(library.sample('jazz', 12), jazz);
  assert.ok(jazz.channels[0].some((value) => value > .1));
  assert.ok(Math.abs(duration(jazz) - 240 / 104) < 1 / jazz.rate);
  const trap = library.sample('trap', 12);
  assert.notEqual(trap.channels[0].length, jazz.channels[0].length);
  assert.notDeepEqual(library.sample('trap', 0).channels[0], library.sample('jazz', 0).channels[0]);
});

test('YouTube player accepts official watch and short links, rejecting lookalike hosts', () => {
  assert.equal(youtubeId('https://youtu.be/M7lc1UVf-VE'), 'M7lc1UVf-VE');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=M7lc1UVf-VE'), 'M7lc1UVf-VE');
  assert.equal(youtubeId('https://www.youtube.com.example.org/watch?v=M7lc1UVf-VE'), null);
  assert.equal(youtubeId('javascript:M7lc1UVf-VE'), null);
});
