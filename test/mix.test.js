import test from 'node:test';
import assert from 'node:assert/strict';
import { activeEffects, channelAudible, compressorControls, compressorCurve, saturationCurve, DEFAULT_FX, editFx, fxReader } from '../public/mix.js';
import { playbackBounds, starterProject } from '../public/audio.js';

test('bypassed effects consume no stages and pad settings remain separate from master', () => {
  const project = starterProject();
  assert.deepEqual(activeEffects(DEFAULT_FX), []);
  editFx(project, 'master', 'compressor', 'glue');
  editFx(project, 0, 'delayMix', 32);
  editFx(project, 0, 'reverbMix', 10);
  assert.deepEqual(activeEffects(fxReader(project, 'master')), ['compressor']);
  assert.deepEqual(activeEffects(fxReader(project, 0)), ['delay', 'reverb']);
  assert.deepEqual(activeEffects(fxReader(project, 1)), []);
  editFx(project, 0, 'delayMix', 0);
  assert.deepEqual(activeEffects(fxReader(project, 0)), ['reverb']);
});

test('solo routing crosses banks and mute overrides solo', () => {
  const { settings } = starterProject();
  assert.equal(channelAudible(settings, 0), true);
  settings[17].solo = true;
  assert.equal(channelAudible(settings, 0), false);
  assert.equal(channelAudible(settings, 17), true);
  settings[17].mute = true;
  assert.equal(channelAudible(settings, 17), false);
});

test('reverse preserves the trim region, and RePitch fits beats before manual transposition', () => {
  const sample = { rate: 4, channels: [new Float32Array(16)] };
  const base = { start: .25, end: .625, pitch: 0, bpm: 120, fitBeats: 4, reverse: true };
  assert.deepEqual(playbackBounds(sample, base), { cycle: 1.5, offset: 1.5, speed: .75, looping: false, seconds: 2 });
  assert.equal(playbackBounds(sample, { ...base, pitch: 12 }).seconds, 1);
  assert.equal(playbackBounds(sample, { ...base, fitBeats: 0, gate: 3, loop: true }).seconds, 3);
  assert.equal(playbackBounds(sample, { ...base, loop: true }).looping, false);
});

test('custom compressor is scoped to one channel and its knee joins both sides continuously', () => {
  const project = starterProject();
  editFx(project, 'master', 'compressor', 'glue');
  editFx(project, 32, 'compressor', 'custom');
  editFx(project, 32, 'comp', { ratio: 4, threshold: -24, knee: 12, makeup: 0 });
  const custom = compressorControls(fxReader(project, 32));
  assert.equal(compressorControls(fxReader(project, 'master')).ratio, 2);
  assert.deepEqual(activeEffects(fxReader(project, 32)), ['compressor']);
  assert.equal(compressorCurve(-31, custom), -31);
  assert.equal(compressorCurve(0, custom), -18);
  for (const join of [-30, -18]) {
    assert.ok(Math.abs(compressorCurve(join - .0001, custom) - compressorCurve(join + .0001, custom)) < .001);
  }
});

test('saturation preserves zero with biased shapes and fully dry bypasses the transfer', () => {
  const drive = { ...DEFAULT_FX, saturation: 70, satBias: 30, satShape: 'tape' };
  assert.equal(saturationCurve(0, drive), 0);
  assert.ok(Math.abs(saturationCurve(.4, drive) + saturationCurve(-.4, drive)) > .1);
  assert.equal(saturationCurve(.25, { ...drive, satMix: 0 }), .25);
});

test('Wavefold turns down peaks after the first corner, keeps silence and stays within full scale', () => {
  const fx = { ...DEFAULT_FX, satShape: 'fold', saturation: 100 };
  assert.equal(saturationCurve(1 / 6.5, fx), 1);
  assert.equal(saturationCurve(2 / 6.5, fx), 0);
  assert.equal(saturationCurve(-1 / 6.5, fx), -1);
  const biased = { ...fx, satBias: 20 };
  assert.equal(saturationCurve(0, biased), 0);
  for (let i = -16; i <= 16; i++) assert.ok(Math.abs(saturationCurve(i / 16, biased)) <= 1);
  assert.equal(saturationCurve(.25, { ...fx, satMix: 0 }), .25);
});

test('new stages are bypassed by default and join the existing chain in a stable order', () => {
  assert.deepEqual(activeEffects(DEFAULT_FX), []);
  const all = { ...DEFAULT_FX, eqLow: 2, filterMix: 20, crushMix: 20, compressor: 'glue',
    saturation: 20, chorusMix: 20, phaserMix: 20, tremoloDepth: 20, delayMix: 20, reverbMix: 20, limiterOn: 1 };
  assert.deepEqual(activeEffects(all), ['eq', 'filter', 'bitcrusher', 'compressor', 'saturation',
    'chorus', 'phaser', 'tremolo', 'delay', 'reverb', 'limiter']);
});
