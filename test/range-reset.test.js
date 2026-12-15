import test from 'node:test';
import assert from 'node:assert/strict';
import { connectRangeReset } from '../public/range-reset.js';

class Input extends EventTarget {
  constructor(value, initial) { super(); this.type = 'range'; this.value = value; this.dataset = { reset: initial }; }
  getAttribute() { return null; }
}
globalThis.HTMLInputElement = Input;
class Root {
  handlers = new Map();
  addEventListener(type, handler) { this.handlers.set(type, handler); }
  fire(type, event) { this.handlers.get(type)(event); }
}

test('double click restores the declared value and emits normal input and change events', () => {
  const root = new Root(); connectRangeReset(root);
  const range = new Input('10', '85'); const events = [];
  range.addEventListener('input', () => events.push('input'));
  range.addEventListener('change', () => events.push('change'));
  root.fire('dblclick', { target: range });
  assert.equal(range.value, '85');
  assert.deepEqual(events, ['input', 'change']);
  range.disabled = true; range.value = '3';
  root.fire('dblclick', { target: range });
  assert.equal(range.value, '3');
});

test('two taps reset a control while a drag does not count as a tap', () => {
  const root = new Root(); connectRangeReset(root);
  const range = new Input('55', '0');
  const pointer = { target: range, button: 0, pointerId: 1, clientX: 10, clientY: 10 };
  root.fire('pointerdown', pointer); root.fire('pointerup', pointer);
  root.fire('pointerdown', pointer); root.fire('pointerup', pointer);
  assert.equal(range.value, '0');
  range.value = '55';
  root.fire('pointerdown', pointer); root.fire('pointerup', { ...pointer, clientX: 30 });
  root.fire('pointerdown', pointer); root.fire('pointerup', pointer);
  assert.equal(range.value, '55');
});
