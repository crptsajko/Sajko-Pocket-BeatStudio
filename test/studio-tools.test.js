import assert from 'node:assert/strict';
import test from 'node:test';
import { automationValue, humanizedHit, padKeys, songAutomation } from '../public/studio-tools.js';
import { starterProject } from '../public/audio.js';
import { enableExtraPatterns, eachEvent, upgradeProject, writeHit } from '../public/song.js';
import { setStepGroove, stepGroove } from '../public/step-groove.js';
import { audioEvents } from '../public/export-formats.js';
import { readProjectFile, writeProjectFile } from '../public/project-file.js';
import { packBank } from '../public/personal-library.js';

function fresh() {
  const p = upgradeProject(starterProject());
  enableExtraPatterns(p);
  p.song.forEach((lane) => lane.fill(-1));
  return p;
}

test('a pad plays scale notes and diatonic chords in the chosen key', () => {
  assert.deepEqual(padKeys(9, 'minor', 0, true), [57, 60, 64]);
  assert.deepEqual(padKeys(9, 'minor', 1, true), [59, 62, 65]);
  assert.deepEqual(padKeys(9, 'minor', 7, false), [69]);
});

test('Song conditions follow a repeating pattern across adjacent clips and restart after a gap', () => {
  const p = fresh();
  writeHit(p, 1, 0, 0, true);
  setStepGroove(p, 1, 0, 0, 0, 0, 1, 100, 0, 0, false, { every: 2, cycle: 2 });
  p.song[0].fill(1, 0, 4);
  const bars = () => {
    const result = [];
    audioEvents(p, true, (_pad, _note, bar) => result.push(bar), true);
    return result;
  };
  assert.deepEqual(bars(), [1, 3]);
  p.songCuts = { '0:0': 4, '0:1': 4, '0:2': 4, '0:3': 4 };
  assert.deepEqual(bars(), [1, 3]);
  p.song[0][1] = -1;
  assert.deepEqual(bars(), [3]);
});

test('a saved scene overlays its bars, filters actual pads, and extends the arrangement', () => {
  const p = fresh();
  writeHit(p, 1, 0, 0, true);
  writeHit(p, 1, 17, 0, true);
  p.song[0][5] = 1;
  p.tools = { sceneSong: { 5: { name: 'Bass', pattern: 1, pads: [17], part: 0 },
    7: { name: 'Bass', pattern: 1, pads: [17], part: 1 } } };
  const hits = [];
  const ticks = audioEvents(p, true, (pad, _note, bar) => hits.push([bar, pad]));
  assert.deepEqual(hits, [[5, 17], [7, 17]]);
  assert.equal(ticks, 8 * 48);
  const live = [];
  eachEvent(p, -1, 0, (pad) => live.push(pad), 0, 0, undefined, undefined, { pattern: 1, pads: [0], part: 9 });
  assert.deepEqual(live, [0]);
});

test('humanize is bounded, repeatable for a given pass, and only affects enabled pads', () => {
  const p = fresh();
  p.tools = { human: { 3: 100 } };
  const note = { key: 60, velocity: 87 };
  assert.deepEqual(humanizedHit(p, 2, note, undefined, 0, 12, 0), { note, groove: undefined, shift: 0 });
  const a = humanizedHit(p, 3, note, undefined, 0, 12, 0);
  assert.deepEqual(a, humanizedHit(p, 3, note, undefined, 0, 12, 0));
  assert.notDeepEqual(a, humanizedHit(p, 3, note, undefined, 0, 12, 1));
  assert.ok(Math.abs(a.shift) <= .018 && a.note.velocity >= 65 && a.note.velocity <= 100);
  assert.equal(note.velocity, 87);
});

test('automation curve uses the default before the first point, interpolates, then holds', () => {
  const p = { tools: { automation: { volume: [[12, 50], [24, 0]], reverb: [] } } };
  assert.deepEqual(songAutomation(p, 0), { volume: 100 });
  assert.deepEqual(songAutomation(p, 18), { volume: 25 });
  assert.equal(automationValue(p.tools.automation.volume, 48, 100), 0);
});

test('version 8 keeps creative settings and conditions; invalid automation is rejected', async () => {
  const p = fresh();
  setStepGroove(p, 1, 0, 0, 0, 0, 1, 100, 0, 0, false, { every: 4, cycle: 4 });
  p.tools = { keys: { root: 9, scale: 'minor' }, human: { 0: 35 },
    scenes: { 0: { name: 'Verse', pattern: 1, pads: [0, 27] } },
    automation: { volume: [[0, 50], [12, 70]] }, duck: { source: 1, target: 17, amount: 45, release: 200 } };
  const file = await writeProjectFile(p).arrayBuffer();
  assert.equal(new Uint8Array(file)[4], 8);
  const reopened = readProjectFile(file);
  assert.deepEqual(reopened.tools, p.tools);
  assert.equal(stepGroove(reopened, 1, 0, 0, 0).every, 4);
  p.tools.automation.volume.reverse();
  const invalid = await writeProjectFile(p).arrayBuffer();
  assert.throws(() => readProjectFile(invalid), /not a valid/);
});

test('custom kits keep local layers and remove links to other banks', () => {
  const p = fresh();
  p.settings[18].layers = [19, 1];
  const sample = { name: 'Kick', cutSource: { id: 'old' }, channels: [new Float32Array(8)] };
  const [item] = packBank(p, 1, (pad) => pad === 18 ? sample : null);
  assert.deepEqual(item.settings.layers, [3]);
  assert.equal(item.slot, 2);
  assert.equal(item.sample.cutSource, undefined);
  assert.equal(item.sample.channels, sample.channels);
});
