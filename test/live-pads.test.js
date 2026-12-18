import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playbackBounds } from '../public/audio.js';
import { createLivePads, padPlayMode } from '../public/live-pads.js';

const voice = () => ({
  releases: 0,
  release() { this.releases++; },
  onEnd(fn) { this.end = fn; },
});

test('Hold tracks separate pointers, and releasing one cannot cut another', async () => {
  const sounds = [voice(), voice()];
  const live = createLivePads((pad) => sounds[pad]);
  await live.press(0, 'hold', 17);
  await live.press(1, 'hold', 19);
  live.release(17);
  assert.deepEqual(sounds.map((item) => item.releases), [1, 0]);
  live.releaseHeld();
  assert.deepEqual(sounds.map((item) => item.releases), [1, 1]);
});

test('release during audio startup and Stop cancel pending presses', async () => {
  let unlock;
  const ready = new Promise((resolve) => { unlock = resolve; });
  const started = [];
  const live = createLivePads(async (pad, loop, current) => {
    await ready;
    if (current()) started.push({ pad, loop });
  });
  const held = live.press(0, 'hold', 'key:q');
  live.release('key:q');
  const toggled = live.press(1, 'toggle', 'key:w');
  live.stop();
  unlock();
  await Promise.all([held, toggled]);
  assert.deepEqual(started, []);
  assert.equal(live.toggled(1), false);
});

test('Toggle stops the same pad, preserves other loops, and clears when a choke ends it', async () => {
  const sounds = [voice(), voice()];
  const changes = [];
  const live = createLivePads((pad, sustained) => {
    assert.equal(sustained, true);
    return sounds[pad];
  }, (pad, active) => changes.push([pad, active]));
  await live.press(0, 'toggle', 1);
  await live.press(1, 'toggle', 2);
  await live.press(0, 'toggle', 3);
  assert.deepEqual(sounds.map((item) => item.releases), [1, 0]);
  sounds[1].end();
  assert.equal(live.toggled(1), false);
  assert.deepEqual(changes, [[0, true], [1, true], [0, false], [1, false]]);
});

test('continuous live playback loops from trimmed offset while ordinary notes remain bounded', () => {
  const sample = { rate: 2, channels: [new Float32Array(8)] };
  const settings = { start: .25, end: .75, pitch: 12, reverse: true };
  assert.equal(padPlayMode(undefined), 'shot');
  assert.deepEqual(playbackBounds(sample, settings), { cycle: 2, offset: 1, speed: 2, looping: false, seconds: 1 });
  assert.deepEqual(playbackBounds(sample, { ...settings, sustain: true }),
    { cycle: 2, offset: 1, speed: 2, looping: true, seconds: Infinity });
});

test('retriggering a live one shot releases its old voice without cutting a different pad', async () => {
  const first = voice();
  const second = voice();
  const retriggered = voice();
  const sounds = [first, second, retriggered];
  const live = createLivePads(() => sounds.shift());
  await live.press(0, 'shot', 1);
  live.release(1);
  assert.equal(first.releases, 0, 'One Shot ignores key up');
  await live.press(1, 'shot', 2);
  await live.press(0, 'shot', 3);
  assert.deepEqual([first.releases, second.releases, retriggered.releases], [1, 0, 0]);
  first.end();
  live.stopPad(0);
  assert.deepEqual([first.releases, second.releases, retriggered.releases], [1, 0, 1]);
});

test('fast retriggers during audio startup play only the latest hit on each pad', async () => {
  let ready;
  const unlock = new Promise((resolve) => { ready = resolve; });
  const played = [];
  const live = createLivePads(async (pad, loop, current, note) => {
    await unlock;
    if (current()) { played.push([pad, note]); return voice(); }
  });
  const presses = [live.press(0, 'shot', 1, 'old'), live.press(2, 'shot', 2, 'other'), live.press(0, 'shot', 3, 'new')];
  ready();
  await Promise.all(presses);
  assert.deepEqual(played, [[2, 'other'], [0, 'new']]);
});

test('Mono cuts live shots, held pads and toggles, keeping only the selected pad', async () => {
  const sounds = Array.from({ length: 4 }, voice);
  const live = createLivePads((pad) => sounds[pad]);
  await live.press(0, 'shot', 'a');
  await live.press(1, 'hold', 'b');
  await live.press(2, 'toggle', 'c');
  await live.press(3, 'toggle', 'd');
  live.stopOthers(3);
  assert.deepEqual(sounds.map(({ releases }) => releases), [1, 1, 1, 0]);
  assert.equal(live.toggled(2), false);
  assert.equal(live.toggled(3), true);
});

test('Mono cancels a previous pad even if sound output is still starting', async () => {
  let unlock;
  const ready = new Promise((resolve) => { unlock = resolve; });
  const started = [];
  const live = createLivePads(async (pad, loop, current) => {
    await ready;
    if (current()) started.push(pad);
  });
  const first = live.press(0, 'shot', 'a');
  live.stopOthers(1);
  const next = live.press(1, 'shot', 'b');
  unlock();
  await Promise.all([first, next]);
  assert.deepEqual(started, [1]);
});
