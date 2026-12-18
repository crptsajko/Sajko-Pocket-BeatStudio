import test from 'node:test';
import assert from 'node:assert/strict';
import { connectPreferences } from '../public/studio-preferences.js';

class Control extends EventTarget {
  constructor(type = 'select-one') { super(); this.type = type; this.checked = false; this.value = ''; }
}

test('legacy settings retain their values and new device preferences save and reload', () => {
  const values = new Map([['sajo-studio-preferences', JSON.stringify({ accent: 'cyan', previewSteps: true })]]);
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  globalThis.document = new EventTarget();
  document.documentElement = { dataset: {} };
  const controls = Object.fromEntries(['accent', 'latency', 'controlSize', 'windowSize', 'previewSteps', 'recordCountIn', 'keyboardPads', 'stopOnHide', 'mixerMeters']
    .map((name) => ['pref-' + name, new Control(['previewSteps', 'recordCountIn', 'keyboardPads', 'stopOnHide', 'mixerMeters'].includes(name) ? 'checkbox' : 'select-one')]));
  controls['settings-menu'] = Object.assign(new Control(), { open: false, contains: () => false, querySelector: () => ({ focus() {} }) });
  controls['studio-settings'] = new Control();
  controls['settings-interface'] = new Control();
  controls['studio-interface'] = new Control();
  controls['interface-size-reset'] = new Control();
  controls['interface-size-dialog'] = { showModal() {} };
  controls['studio-settings-dialog'] = { showModal() {} };
  const get = (id) => controls[id];
  const first = connectPreferences(get);
  assert.equal(first.accent, 'cyan');
  assert.equal(first.controlSize, 'compact');
  assert.equal(document.documentElement.dataset.windowSize, 'standard');
  controls['pref-controlSize'].value = 'large';
  controls['pref-controlSize'].dispatchEvent(new Event('change'));
  controls['pref-windowSize'].value = 'compact';
  controls['pref-windowSize'].dispatchEvent(new Event('change'));
  assert.equal(document.documentElement.dataset.controlSize, 'large');
  assert.equal(document.documentElement.dataset.windowSize, 'compact');
  assert.equal(first.previewSteps, true);
  assert.equal(first.keyboardPads, true);
  assert.equal(first.stopOnHide, false);
  assert.equal(first.mixerMeters, true);
  controls['pref-mixerMeters'].checked = false;
  controls['pref-mixerMeters'].dispatchEvent(new Event('change'));
  const saved = JSON.parse(values.get('sajo-studio-preferences'));
  assert.equal(saved.mixerMeters, false);
  assert.equal(saved.previewSteps, true);
  const reloaded = connectPreferences(get);
  assert.equal(reloaded.mixerMeters, false);
  assert.equal(reloaded.controlSize, 'large');
  assert.equal(reloaded.windowSize, 'compact');
  controls['interface-size-reset'].dispatchEvent(new Event('click'));
  assert.equal(document.documentElement.dataset.controlSize, 'compact');
  assert.equal(document.documentElement.dataset.windowSize, 'standard');
  values.set('sajo-studio-preferences', JSON.stringify({ controlSize: 'bad', windowSize: 'invalid', accent: 'cyan' }));
  const fallback = connectPreferences(get);
  assert.equal(fallback.controlSize, 'compact');
  assert.equal(fallback.windowSize, 'standard');
  assert.equal(fallback.accent, 'cyan');
});
