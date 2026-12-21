import assert from 'node:assert/strict';
import test from 'node:test';
import { starterProject, duration } from '../public/audio.js';
import { copyPattern, eachEvent, hasEvents, hasHit, noteSettings, notesAt, patternHasData, songBars, upgradeProject, visibleNotesByBar, writeHit } from '../public/song.js';
import { rhythmFor } from '../public/rhythm.js';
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

test('a pattern copy includes hidden steps and piano notes across banks, without linking edits or changing Song', () => {
  const project = upgradeProject(starterProject());
  const note = { pad: 49, key: 65, velocity: 61, ticks: 4 };
  writeHit(project, 1, 49, 56, true); // A triplet hit outside the default 4/4 meter.
  project.tripletNotes[1][1].push(note);
  project.notes[1][3].push({ ...note, ticks: 3 });
  project.song[12][0] = 2;
  writeHit(project, 2, 48, 0, true);
  assert.equal(patternHasData(project, 1), true);
  assert.equal(patternHasData(project, 3), false);

  copyPattern(project, 1, 2);
  assert.equal(project.song[12][0], 2);
  assert.equal(hasHit(project, 2, 48, 0), false);
  assert.equal(hasHit(project, 2, 49, 56), true);
  const events = [];
  eachEvent(project, 0, 0, (pad, entry) => events.push([pad, entry]), 4);
  assert.deepEqual(events, [[49, note]]);

  project.tripletNotes[2][1][0].velocity = 100;
  project.notes[2][3][0].velocity = 90;
  writeHit(project, 2, 49, 56, false);
  assert.equal(note.velocity, 61);
  assert.equal(project.notes[1][3][0].velocity, 61);
  assert.equal(hasHit(project, 1, 49, 56), true);
});

test('extended patterns preserve hidden bars, copy independently, and Song plays successive bars', () => {
  const project = upgradeProject(starterProject());
  const old = project.patterns[0].slice();
  project.patternLengths[1] = 2;
  writeHit(project, 1, 0, 0, true, 0);
  writeHit(project, 1, 1, 3, true, 1);
  notesAt(project, 1, 6, 1).push({ pad: 2, key: 54, velocity: 34, ticks: 3, oneShot: true });
  assert.equal(hasEvents({ ...project, active: 1 }, false), true);
  project.patternLengths[1] = 1;
  assert.equal(hasHit(project, 1, 1, 3, 1), true);
  project.patternLengths[1] = 2;
  project.song[0].fill(1, 8, 12);
  assert.equal(songBars(project), 12);
  const at = (bar, tick) => {
    const result = [];
    eachEvent(project, bar, 0, (pad, note) => result.push([pad, note?.key ?? null]), tick);
    return result;
  };
  assert.deepEqual(at(8, 0), [[0, null]]);
  assert.deepEqual(at(9, 3), [[1, null]]);
  assert.deepEqual(at(9, 6), [[2, 54]]);
  assert.deepEqual(at(10, 0), [[0, null]]);
  copyPattern(project, 1, 2);
  assert.equal(project.patternLengths[2], 2);
  assert.equal(hasHit(project, 2, 1, 3, 1), true);
  notesAt(project, 2, 6, 1)[0].velocity = 99;
  assert.equal(notesAt(project, 1, 6, 1)[0].velocity, 34);
  assert.deepEqual(project.patterns[0], old);
});

test('16 Levels notes keep sample one-shot length and apply pitch and velocity', () => {
  const settings = { pitch: 1, volume: 80 };
  const note = { key: 52, velocity: 40, ticks: 3, oneShot: true };
  assert.deepEqual(noteSettings(settings, note, 120), { pitch: -7, volume: 32 });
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

test('window projection preserves sustained notes, order, and exact end boundaries', () => {
  const project = upgradeProject(starterProject());
  const rhythm = rhythmFor(project);
  const endsAtWindow = { pad: 0, ticks: rhythm.ticks };
  const sustained = { pad: 0, ticks: rhythm.ticks * 2 + 1 };
  const newNote = { pad: 0, ticks: 3 };
  notesAt(project, 0, 0, 0).push(endsAtWindow, sustained);
  notesAt(project, 0, 0, 1).push(newNote, { pad: 1, ticks: 3 });
  const result = visibleNotesByBar(project, 0, [1, 2, 3], rhythm, (note) => note.pad === 0);
  assert.deepEqual([...result], [
    [1, [
      { note: sustained, tick: -rhythm.ticks, originBar: 0, originTick: 0 },
      { note: newNote, tick: 0, originBar: 1, originTick: 0 },
    ]],
    [2, [{ note: sustained, tick: -2 * rhythm.ticks, originBar: 0, originTick: 0 }]],
    [3, []],
  ]);
});
