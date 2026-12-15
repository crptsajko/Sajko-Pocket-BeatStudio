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
  const controls = Object.fromEntries(['accent', 'latency', 'previewSteps', 'recordCountIn', 'keyboardPads', 'stopOnHide', 'mixerMeters']
    .map((name) => ['pref-' + name, new Control(['previewSteps', 'recordCountIn', 'keyboardPads', 'stopOnHide', 'mixerMeters'].includes(name) ? 'checkbox' : 'select-one')]));
  controls['settings-menu'] = Object.assign(new Control(), { open: false, contains: () => false, querySelector: () => ({ focus() {} }) });
  controls['studio-settings'] = new Control();
  controls['studio-settings-dialog'] = { showModal() {} };
  const get = (id) => controls[id];
  const first = connectPreferences(get);
  assert.equal(first.accent, 'cyan');
  assert.equal(first.previewSteps, true);
  assert.equal(first.keyboardPads, true);
  assert.equal(first.stopOnHide, false);
  assert.equal(first.mixerMeters, true);
  controls['pref-mixerMeters'].checked = false;
  controls['pref-mixerMeters'].dispatchEvent(new Event('change'));
  const saved = JSON.parse(values.get('sajo-studio-preferences'));
  assert.equal(saved.mixerMeters, false);
  assert.equal(saved.previewSteps, true);
  assert.equal(connectPreferences(get).mixerMeters, false);
});
