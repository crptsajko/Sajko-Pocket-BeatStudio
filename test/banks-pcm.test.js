import test from 'node:test';
import assert from 'node:assert/strict';
import { starterProject, encodeWav } from '../public/audio.js';
import { BANKS, PAD_COUNT, padLabel } from '../public/banks.js';
import { eachEvent, upgradeProject } from '../public/song.js';
import { readPcm16 } from '../public/pcm.js';

test('old bank A survives migration, and banks B and D keep distinct events and kits', () => {
  const project = starterProject();
  project.patterns = project.patterns.map((pattern) => pattern.slice(0, 16));
  project.settings = project.settings.slice(0, 16);
  project.song = Array.from({ length: 4 }, () => Array(8).fill(-1));
  project.song[0][0] = 0;
  project.kit = 'jazz';
  upgradeProject(project);
  assert.deepEqual(project.kits, ['jazz', 'empty', 'empty', 'empty']);
  assert.equal(project.settings.length, PAD_COUNT);
  assert.equal(padLabel(16), 'B01');
  assert.equal(padLabel(PAD_COUNT - 1), 'D16');
  assert.equal(BANKS.length, 4);
  project.patterns[0][16] = 1;
  project.patterns[0][63] = 1;
  project.song[4][0] = 0;
  project.song[15][2] = 0;
  const events = (bar) => {
    const result = [];
    eachEvent(project, bar, 0, (pad) => result.push(pad));
    return result;
  };
  assert.deepEqual(events(0), [0, 2, 16]);
  assert.deepEqual(events(2), [63]);
  assert.deepEqual(events(-1), [0, 2, 16, 63]);
});

test('Android PCM recordings decode in JavaScript without OfflineAudioContext', () => {
  const audio = encodeWav([Float32Array.of(.5, -1, 0), Float32Array.of(0, .25, -.5)], 44100);
  const decoded = readPcm16(audio);
  assert.equal(decoded.rate, 44100);
  assert.deepEqual(Array.from(decoded.channels[0]), [.5, -1, 0]);
  assert.deepEqual(Array.from(decoded.channels[1]), [0, .25, -.5]);
  assert.equal(readPcm16(audio.slice(0, -1)), null);
  assert.throws(() => readPcm16(encodeWav([new Float32Array(488001)], 8000)), /60 seconds/);
});
