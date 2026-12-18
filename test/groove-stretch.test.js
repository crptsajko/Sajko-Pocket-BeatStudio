import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProject } from '../public/project-menu.js';
import { cutSource, linkedUpdates } from '../public/linked-cuts.js';
import { extractSlice } from '../public/sample-analysis.js';
import { readProjectFile, writeProjectFile } from '../public/project-file.js';
import { copyPattern, eachEvent, notesAt, upgradeProject, writeHit } from '../public/song.js';
import { hitOffsets, setStepGroove, stepGroove } from '../public/step-groove.js';
import { encodeMidi } from '../public/export-formats.js';
import { stretchChannels, stretchRatio } from '../public/time-stretch.js';

test('linked slicing keeps the sequence and rebuilds only the neighbors after .spbm round trip', async () => {
  const project = upgradeProject(makeProject());
  const channels = [Float32Array.from({ length: 8000 }, (_, i) => i / 8000)];
  const original = { name: 'Break', rate: 8000, channels };
  const regions = [{ start: 0, end: .25 }, { start: .25, end: .5 }, { start: .5, end: 1 }];
  project.draft = { sample: { ...original, cutSource: cutSource('break', regions) }, settings: project.settings[0] };
  regions.forEach((region, index) => {
    project.samples[index + 16] = { ...extractSlice(original, region, index), slice: { group: 'break', index, name: 'Break' } };
  });
  notesAt(project, 0, 0).push({ pad: 16, key: 60, ticks: 12, velocity: 90, sliceRoll: true });
  const reopened = readProjectFile(await writeProjectFile(project).arrayBuffer());
  assert.deepEqual(reopened.draft.sample.cutSource, project.draft.sample.cutSource);
  const moved = { ...reopened.draft.sample, cutSource: { group: 'break', boundaries: [0, .375, .5, 1] } };
  const updated = linkedUpdates(reopened.samples, moved, reopened.draft.sample.cutSource.boundaries);
  assert.deepEqual(updated.map(({ pad, sample }) => [pad, sample.channels[0].length]), [[16, 3000], [17, 1000]]);
  assert.equal(updated[1].sample.channels[0][0], .375);
  assert.equal(reopened.samples[16].channels[0].length, 2000);
  assert.deepEqual(notesAt(reopened, 0, 0), notesAt(project, 0, 0));
});

test('step groove survives pattern copying and portable export, applies in Song and MIDI, and clears with its hit', async () => {
  const project = upgradeProject(makeProject());
  project.bpm = 120;
  writeHit(project, 0, 0, 3, true);
  setStepGroove(project, 0, 0, 3, 0, -10, 3);
  copyPattern(project, 0, 1);
  project.song[0][0] = 1;
  const reopened = readProjectFile(await writeProjectFile(project).arrayBuffer());
  const events = [];
  eachEvent(reopened, 0, 1, (pad, note, groove) => events.push({ pad, note, groove }));
  assert.deepEqual(events, [{ pad: 0, note: null, groove: { offset: -10, repeats: 3 } }]);
  assert.deepEqual(hitOffsets(reopened, 3, events[0].groove).map((n) => Math.round(n * 1000)), [-10, 35, 80]);
  assert.equal(hitOffsets(reopened, 0, events[0].groove)[0], 0);
  const midi = encodeMidi(reopened, true, () => 'Kick');
  assert.equal(midi.filter((byte, i) => byte === 0x99 && midi[i + 1] === 36).length, 3);
  assert.equal(midi[midi.indexOf(0x99) - 1], 110); // 120 MIDI ticks minus 10 ms at 120 BPM.
  writeHit(reopened, 1, 0, 3, false);
  assert.equal(stepGroove(reopened, 1, 0, 3, 0), undefined);
  assert.equal(stepGroove(reopened, 0, 0, 3, 0).repeats, 3);
});

test('offline stretch changes duration in either direction and preserves a 440 Hz stereo tone', () => {
  const rate = 16000, frequency = 440;
  const left = Float32Array.from({ length: rate }, (_, i) => .75 * Math.sin(i * 2 * Math.PI * frequency / rate));
  const right = left.map((value) => -value);
  for (const bpm of [80, 160]) {
    const ratio = stretchRatio(120, bpm);
    const [a, b] = stretchChannels([left, right], rate, ratio);
    assert.equal(a.length, Math.round(left.length * ratio));
    let crossings = 0;
    const first = rate / 10;
    const last = a.length - first;
    for (let i = first; i < last; i++) {
      if (a[i] > 0 && a[i - 1] <= 0) crossings++;
      assert.ok(Math.abs(a[i] + b[i]) < 1e-7);
    }
    assert.ok(Math.abs(crossings * rate / (last - first) - frequency) < 5);
  }
  assert.throws(() => stretchChannels([left], rate, 3), /shorter trim/);
});
