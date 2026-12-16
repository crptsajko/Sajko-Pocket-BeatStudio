import test from 'node:test';
import assert from 'node:assert/strict';
import { eqBands, bandActive } from '../public/eq.js';
import { delayMilliseconds } from '../public/fx-options.js';
import { activeEffects } from '../public/mix.js';
import { makeProject } from '../public/project-menu.js';
import { upgradeProject } from '../public/song.js';
import { readProjectFile, writeProjectFile } from '../public/project-file.js';

test('legacy EQ stays three-band in sound and v3 on disk', async () => {
  const eq = { eqLow: 3, eqMid: -2, eqHigh: 4 };
  assert.deepEqual(eqBands(eq).filter(bandActive).map(({ frequency, gain }) => [frequency, gain]), [[180, 3], [1000, -2], [5000, 4]]);
  const project = upgradeProject(makeProject());
  project.mix = { master: eq, pads: {} };
  const encoded = await writeProjectFile(project).arrayBuffer();
  assert.equal(new Uint8Array(encoded)[4], 3);
  assert.deepEqual(readProjectFile(encoded).mix, project.mix);
});

test('advanced settings round trip in v4, keeping bypass without losing settings', async () => {
  const project = upgradeProject(makeProject());
  const bands = eqBands({ eqMid: 5 });
  bands[0] = { ...bands[0], enabled: true, slope: 24, q: .71 };
  project.mix = {
    master: { eqBands: bands, delayMix: 40, delaySync: '1/8D', bypassed: { eq: true } },
    pads: { 12: { crushMix: 100, crushRate: 12000, chorusStereo: 100, satOversample: '4x' } },
  };
  const encoded = await writeProjectFile(project).arrayBuffer();
  assert.equal(new Uint8Array(encoded)[4], 4);
  const { mix } = readProjectFile(encoded);
  assert.deepEqual(mix, project.mix);
  assert.deepEqual(activeEffects(mix.master), ['delay']);
  delete mix.master.bypassed;
  assert.deepEqual(activeEffects(mix.master), ['eq', 'delay']);
  bands[0].q = 0;
  const invalid = await writeProjectFile(project).arrayBuffer();
  assert.throws(() => readProjectFile(invalid), /valid SAJKO Pocket BeatStudio project/);
});

test('synced delays derive actual time from tempo while free mode uses milliseconds', () => {
  assert.equal(delayMilliseconds({ delaySync: '1/8D', delayTime: 200 }, 120), 375);
  assert.equal(delayMilliseconds({ delaySync: '1/4', delayTime: 200 }, 40), 1500);
  assert.equal(delayMilliseconds({ delaySync: 'free', delayTime: 200 }, 120), 200);
});
