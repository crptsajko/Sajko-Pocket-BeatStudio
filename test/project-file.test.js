import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from '../public/audio.js';
import { outputOptions } from '../public/file-ui.js';
import { makeProject, templates } from '../public/project-menu.js';
import { readProjectFile, writeProjectFile } from '../public/project-file.js';
import { setStepGroove, stepGroove } from '../public/step-groove.js';
import { ensurePatternBars, hasHit, notesAt, upgradeProject, writeHit } from '../public/song.js';

test('project file preserves stereo sample data, effects, chop settings and export options', async () => {
  const project = upgradeProject(makeProject(templates[0]));
  project.samples[63] = {
    name: 'First take', rate: 48000,
    channels: [Float32Array.from([.001, -.84, 1]), Float32Array.from([.2, -.24, .57])],
    source: { url: 'https://example.com/song.wav', license: 'CC0', creator: 'S. Example' },
  };
  project.settings[63].choke = 'D';
  project.settings[63].playMode = 'hold';
  project.settings[63].pitch = -5;
  project.settings[63].reverse = true;
  project.mix = { master: { compressor: 'custom', comp: { ratio: 4.3 } }, pads: { 63: { reverbTail: 500, satShape: 'fold', saturation: 50 } } };
  project.song[15][6] = 1;
  project.output = { format: 'wav', rate: 96000, bits: 24 };
  const file = await writeProjectFile(project).arrayBuffer();
  const reopened = readProjectFile(file);
  assert.deepEqual(reopened, project);
  for (const pcm of reopened.samples[63].channels) assert.equal(pcm.buffer.byteLength, pcm.byteLength);
});

test('project loading rejects truncation, excess bytes, malformed patterns and invalid PCM', async () => {
  const project = upgradeProject(makeProject());
  const out = await writeProjectFile(project).arrayBuffer();
  assert.throws(() => readProjectFile(out.slice(0, out.byteLength - 1)), /valid SAJKO Pocket BeatStudio project/);
  const extra = new Uint8Array(out.byteLength + 5);
  extra.set(new Uint8Array(out));
  assert.throws(() => readProjectFile(extra.buffer), /valid SAJKO Pocket BeatStudio project/);
  project.patterns[0].pop();
  const malformed = await writeProjectFile(project).arrayBuffer();
  assert.throws(() => readProjectFile(malformed), /valid SAJKO Pocket BeatStudio project/);
  project.patterns[0].push(0);
  project.samples[2] = { name: 'Sample', rate: 44100, channels: [new Float32Array([1, NaN])] };
  const invalidAudio = await writeProjectFile(project).arrayBuffer();
  assert.throws(() => readProjectFile(invalidAudio), /valid SAJKO Pocket BeatStudio project/);
});

test('legacy projects open with their original events and new files preserve hidden bars and full song', async () => {
  const legacy = upgradeProject(makeProject(templates[0]));
  delete legacy.patternLengths;
  delete legacy.extraBars;
  legacy.song = legacy.song.map((lane) => lane.slice(0, 8));
  legacy.song[0][7] = 0;
  const oldFile = await writeProjectFile(legacy).arrayBuffer();
  assert.equal(new Uint8Array(oldFile)[4], 1);
  const restored = upgradeProject(readProjectFile(oldFile));
  assert.deepEqual(restored.patterns, legacy.patterns);
  assert.equal(restored.song[0][7], 0);
  assert.equal(restored.song[0][8], -1);
  restored.patternLengths[0] = 4;
  writeHit(restored, 0, 2, 3, true, 3);
  notesAt(restored, 0, 6, 3).push({ pad: 2, key: 53, velocity: 40, ticks: 3, oneShot: true });
  restored.song[0][31] = 0;
  const saved = await writeProjectFile(restored).arrayBuffer();
  assert.equal(new Uint8Array(saved)[4], 2);
  const reopened = readProjectFile(saved);
  assert.equal(hasHit(reopened, 0, 2, 3, 3), true);
  assert.equal(notesAt(reopened, 0, 6, 3)[0].oneShot, true);
  assert.equal(reopened.song[0][31], 0);
  assert.deepEqual(reopened.patterns, legacy.patterns);
});

test('24-bit stereo WAV writes chosen rate, interleaving and signed PCM range', () => {
  const bytes = encodeWav([Float32Array.of(-1, .5), Float32Array.of(1, 0)], 96000, 24);
  const header = new DataView(bytes);
  assert.equal(header.getUint32(24, true), 96000);
  assert.equal(header.getUint32(28, true), 576000);
  assert.equal(header.getUint16(34, true), 24);
  assert.deepEqual([...new Uint8Array(bytes, 44)], [0,0,128, 255,255,127, 0,0,64, 0,0,0]);
  assert.equal(outputOptions({ format: 'mp3', rate: 96000, kbps: 320 }).rate, 44100);
});

test('new effects round-trip with a version that older SAJKO Pocket BeatStudio versions cannot silently ignore', async () => {
  const project = upgradeProject(makeProject());
  project.mix = { master: { limiterOn: 1, limiterThreshold: -3, limiterRelease: 60 },
    pads: { 5: { filterType: 'bandpass', filterMix: 90, filterQ: 2.5, crushBits: 8, crushMix: 40 } } };
  const file = await writeProjectFile(project).arrayBuffer();
  assert.equal(new Uint8Array(file)[4], 3);
  const restored = readProjectFile(file);
  assert.deepEqual(restored.mix, project.mix);
  const invalid = upgradeProject(makeProject());
  invalid.mix = { master: { filterType: 'surprise' }, pads: {} };
  const malformed = await writeProjectFile(invalid).arrayBuffer();
  assert.throws(() => readProjectFile(malformed));
  const legacy = upgradeProject(makeProject());
  const oldFile = await writeProjectFile(legacy).arrayBuffer();
  assert.equal(new Uint8Array(oldFile)[4], 2);
  assert.doesNotThrow(() => readProjectFile(oldFile));
});

test('new project setup values survive a portable project round trip', async () => {
  const project = upgradeProject(makeProject());
  Object.assign(project, {
    name: 'Studio setup', bpm: 127, swing: 13, meter: '7/8', grid: 'triplet',
    countIn: 2, clickVolume: 65, output: { format: 'mp3', rate: 48000, bits: 16, kbps: 256 },
  });
  const reopened = readProjectFile(await writeProjectFile(project).arrayBuffer());
  for (const key of ['name', 'bpm', 'swing', 'meter', 'grid', 'countIn', 'clickVolume', 'output']) {
    assert.deepEqual(reopened[key], project[key]);
  }
});

test('a working sample round trips without occupying a pad or changing saved pad playback', async () => {
  const project = upgradeProject(makeProject());
  const sound = { name: 'Unassigned', rate: 48000, channels: [Float32Array.of(.4, -.2, .1)] };
  project.draft = { sample: sound, settings: { ...project.settings[0], start: .25, reverse: true } };
  project.settings[0].playMode = 'toggle';
  const file = await writeProjectFile(project).arrayBuffer();
  assert.equal(new Uint8Array(file)[4], 5);
  const reopened = readProjectFile(file);
  assert.deepEqual(reopened, project);
  assert.deepEqual(Object.keys(reopened.samples), []);
  const wrongVersion = file.slice(0);
  new Uint8Array(wrongVersion)[4] = 4;
  assert.throws(() => readProjectFile(wrongVersion), /not a valid/);
});

test('cleared factory pads and project confirmation preference survive export and import', async () => {
  const project = upgradeProject(makeProject());
  project.kits[0] = 'factory';
  project.samples[0] = { name: 'Empty pad', rate: 32000, channels: [new Float32Array(1)], empty: true };
  project.padClearNoConfirm = true;
  project.patterns[0][0] = 5;
  const reopened = readProjectFile(await writeProjectFile(project).arrayBuffer());
  assert.equal(reopened.samples[0].empty, true);
  assert.equal(reopened.samples[0].channels[0][0], 0);
  assert.equal(reopened.padClearNoConfirm, true);
  assert.equal(reopened.patterns[0][0], 5);
});

test('long patterns and held step hits require v6 and survive opening the project', async () => {
  const project = upgradeProject(makeProject());
  ensurePatternBars(project, 0, 62);
  writeHit(project, 0, 2, 3, true, 60);
  setStepGroove(project, 0, 60, 3, 2, 0, 1, 84, 1, 900, true);
  notesAt(project, 0, 6, 20).push({ pad: 2, key: 53, velocity: 40, ticks: 500, loop: true });
  project.song[0][61] = 0;
  const file = await writeProjectFile(project).arrayBuffer();
  assert.equal(new Uint8Array(file)[4], 6);
  const reopened = readProjectFile(file);
  assert.equal(hasHit(reopened, 0, 2, 3, 60), true);
  assert.equal(stepGroove(reopened, 0, 60, 3, 2).gate, 900);
  assert.deepEqual(reopened, project);
  new Uint8Array(file)[4] = 5;
  assert.throws(() => readProjectFile(file), /newer format/);
});
