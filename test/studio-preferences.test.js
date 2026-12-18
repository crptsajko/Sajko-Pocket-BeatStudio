import test from 'node:test';
import assert from 'node:assert/strict';
import { connectPreferences } from '../public/studio-preferences.js';

class Control extends EventTarget {
  constructor(type = 'select-one') { super(); this.type = type; this.checked = false; this.value = ''; this.attrs = {}; }
  setAttribute(name, value) { this.attrs[name] = value; }
}

test('device preferences migrate old sizes and persist independent performance controls', () => {
  const values = new Map([['sajo-studio-preferences', JSON.stringify({ accent: 'cyan', previewSteps: true, controlSize: 'large', windowSize: 'compact' })]]);
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  globalThis.document = new EventTarget();
  const css = new Map();
  const classes = new Set();
  document.documentElement = { dataset: {}, classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) }, style: { setProperty: (key, value) => css.set(key, value) } };
  const sizeNames = ['iconSize', 'buttonSize', 'padSize', 'windowSize'];
  const booleanNames = ['previewSteps', 'recordCountIn', 'keyboardPads', 'stopOnHide', 'mixerMeters', 'padWaveforms', 'waveMotion', 'compactWave'];
  const controls = Object.fromEntries(['accent', 'latency', ...sizeNames, ...booleanNames]
    .map((name) => ['pref-' + name, new Control(sizeNames.includes(name) ? 'range' : booleanNames.includes(name) ? 'checkbox' : 'select-one')]));
  for (const name of sizeNames) controls['size-' + name] = { textContent: '' };
  controls['settings-menu'] = Object.assign(new Control(), { open: false, contains: () => false, querySelector: () => ({ focus() {} }) });
  for (const id of ['studio-settings', 'settings-interface', 'studio-interface', 'interface-size-reset', 'settings-performance', 'studio-performance', 'performance-lightweight', 'performance-reset']) controls[id] = new Control();
  controls['performance-dialog'] = controls['interface-size-dialog'] = controls['studio-settings-dialog'] = { showModal() {}, close() {} };
  const get = (id) => controls[id];
  const first = connectPreferences(get);
  assert.deepEqual([first.buttonSize, first.iconSize, first.padSize, first.windowSize], [115, 115, 100, 85]);
  assert.equal(first.accent, 'cyan');
  assert.equal(first.previewSteps, true);
  assert.deepEqual([first.padWaveforms, first.waveMotion, first.compactWave, first.mixerMeters], [true, true, false, true]);
  controls['performance-lightweight'].dispatchEvent(new Event('click'));
  assert.deepEqual([first.padWaveforms, first.waveMotion, first.compactWave, first.mixerMeters], [false, false, true, false]);
  assert.deepEqual([...classes].sort(), ['compact-pad-wave', 'hide-pad-waves']);
  controls['pref-padWaveforms'].checked = true;
  controls['pref-padWaveforms'].dispatchEvent(new Event('change'));
  assert.equal(classes.has('hide-pad-waves'), false);
  assert.equal(first.waveMotion, false);
  const change = (name, value) => { controls['pref-' + name].value = String(value); controls['pref-' + name].dispatchEvent(new Event('input')); };
  change('buttonSize', 83); change('iconSize', 120); change('padSize', 130); change('windowSize', 110);
  assert.equal(css.get('--button-size-scale'), .83);
  assert.equal(css.get('--icon-size-scale'), 1.2);
  assert.equal(css.get('--icon-button-scale'), 120 / 83);
  assert.equal(css.get('--pad-size-scale'), 1.3);
  assert.equal(css.get('--window-size-scale'), 1.1);
  assert.equal(controls['size-iconSize'].textContent, '120%');
  assert.equal(controls['pref-iconSize'].attrs['aria-valuetext'], '120%');
  const saved = JSON.parse(values.get('sajo-studio-preferences'));
  assert.deepEqual([saved.buttonSize, saved.iconSize, saved.padSize, saved.windowSize], [83, 120, 130, 110]);
  const reloaded = connectPreferences(get);
  assert.deepEqual([reloaded.buttonSize, reloaded.iconSize, reloaded.padSize, reloaded.windowSize], [83, 120, 130, 110]);
  assert.deepEqual([reloaded.padWaveforms, reloaded.waveMotion, reloaded.compactWave, reloaded.mixerMeters], [true, false, true, false]);
  controls['performance-reset'].dispatchEvent(new Event('click'));
  assert.deepEqual([reloaded.padWaveforms, reloaded.waveMotion, reloaded.compactWave, reloaded.mixerMeters], [true, true, false, true]);
  assert.equal(classes.size, 0);
  assert.equal(reloaded.buttonSize, 83);
  controls['interface-size-reset'].dispatchEvent(new Event('click'));
  assert.deepEqual([css.get('--button-size-scale'), css.get('--icon-size-scale'), css.get('--pad-size-scale'), css.get('--window-size-scale')], [.9, .9, 1, 1]);
  values.set('sajo-studio-preferences', JSON.stringify({ buttonSize: 999, iconSize: 'bad', padSize: -1, windowSize: 'invalid', accent: 'cyan' }));
  const fallback = connectPreferences(get);
  assert.deepEqual([fallback.buttonSize, fallback.iconSize, fallback.padSize, fallback.windowSize], [90, 90, 100, 100]);
  assert.equal(fallback.accent, 'cyan');
});
