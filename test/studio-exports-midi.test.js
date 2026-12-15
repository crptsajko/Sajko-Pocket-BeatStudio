import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from '../public/audio.js';
import { audioEvents, encodeAiff, encodeMidi } from '../public/export-formats.js';
import { zipTracks } from '../public/track-zip.js';
import { makeProject } from '../public/project-menu.js';
import { upgradeProject, writeHit } from '../public/song.js';
import { makeMidiClock, midiDecoder } from '../public/midi.js';

test('32-bit WAV preserves float headroom and AIFF writes big-endian interleaved PCM', () => {
  const input = [Float32Array.of(1.125, -.5), Float32Array.of(-1, .25)];
  const wav = new DataView(encodeWav(input, 48000, 32));
  assert.equal(wav.getUint16(20, true), 3);
  assert.equal(wav.getFloat32(58, true), 1.125);
  assert.equal(wav.getFloat32(62, true), -1);
  const aiff = new DataView(encodeAiff(input, 48000, 24));
  assert.equal(aiff.getUint32(8), 0x41494646);
  assert.equal(aiff.getUint32(22), 2);
  assert.equal(aiff.getUint16(26), 24);
  assert.equal(aiff.getUint32(30), 48000 * 2 ** 16);
  assert.deepEqual([...new Uint8Array(aiff.buffer, 54, 6)], [127, 255, 255, 128, 0, 0]);
});

test('aligned ZIP contains the named PCM entry, CRC and intact data', async () => {
  const bytes = new TextEncoder().encode('123456789').buffer;
  const archive = new DataView(await zipTracks([{ name: 'A01.wav', buffer: bytes }]).arrayBuffer());
  assert.equal(archive.getUint32(14, true), 0xcbf43926);
  assert.equal(new TextDecoder().decode(new Uint8Array(archive.buffer, 30, 7)), 'A01.wav');
  assert.deepEqual(new Uint8Array(archive.buffer, 37, 9), new Uint8Array(bytes));
  assert.equal(archive.getUint32(46, true), 0x02014b50);
});

test('MIDI includes a tempo track and preserves swing placement in a pattern spanning multiple bars', () => {
  const project = upgradeProject(makeProject());
  project.bpm = 120;
  project.swing = 50;
  project.patternLengths[0] = 2;
  writeHit(project, 0, 0, 3, true, 1);
  const events = [];
  assert.equal(audioEvents(project, false, (...event) => events.push(event)), 96);
  assert.deepEqual(events, [[0, null, 1, 3]]);
  const bytes = encodeMidi(project, false, () => 'Kick');
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint32(0), 0x4d546864);
  assert.equal(view.getUint16(10), 2);
  assert.equal(view.getUint16(12), 480);
  const at = bytes.indexOf(0x99);
  assert.deepEqual([...bytes.slice(at - 2, at + 3)], [0x90, 0x16, 0x99, 36, 100]); // delta 2070
});

test('MIDI handles running status and interleaved clocks; noisy clock samples still estimate BPM', () => {
  const events = [];
  const decode = midiDecoder((...message) => events.push(message));
  decode([0x90, 36, 0xf8], 0);
  decode([90, 37, 0, 0xb2, 20, 64], 2);
  assert.deepEqual(events, [[0xf8, 0, 0, 0], [0x90, 36, 90, 2], [0x90, 37, 0, 2], [0xb2, 20, 64, 2]]);
  const clock = makeMidiClock();
  let latest;
  for (let i = 0; i <= 24; i++) latest = clock(i * 60000 / (24 * 128) + (i % 3 - 1) * 2);
  assert.equal(latest, 128);
});
