import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from '../public/audio.js';
import { outputOptions } from '../public/file-ui.js';
import { makeProject, templates } from '../public/project-menu.js';
import { readProjectFile, writeProjectFile } from '../public/project-file.js';
import { upgradeProject } from '../public/song.js';

test('project file preserves stereo sample data, effects, chop settings and export options', async () => {
  const project = upgradeProject(makeProject(templates[0]));
  project.samples[63] = {
    name: 'First take', rate: 48000,
    channels: [Float32Array.from([.001, -.84, 1]), Float32Array.from([.2, -.24, .57])],
    source: { url: 'https://example.com/song.wav', license: 'CC0' },
  };
  project.settings[63].choke = 'D';
  project.settings[63].playMode = 'hold';
  project.settings[63].pitch = -5;
  project.settings[63].reverse = true;
  project.mix = { master: { compressor: 'custom', comp: { ratio: 4.3 } }, pads: { 63: { reverbTail: 500 } } };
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
  assert.throws(() => readProjectFile(out.slice(0, out.byteLength - 1)), /valid SAJO project/);
  const extra = new Uint8Array(out.byteLength + 5);
  extra.set(new Uint8Array(out));
  assert.throws(() => readProjectFile(extra.buffer), /valid SAJO project/);
  project.patterns[0].pop();
  const malformed = await writeProjectFile(project).arrayBuffer();
  assert.throws(() => readProjectFile(malformed), /valid SAJO project/);
  project.patterns[0].push(0);
  project.samples[2] = { name: 'Sample', rate: 44100, channels: [new Float32Array([1, NaN])] };
  const invalidAudio = await writeProjectFile(project).arrayBuffer();
  assert.throws(() => readProjectFile(invalidAudio), /valid SAJO project/);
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
