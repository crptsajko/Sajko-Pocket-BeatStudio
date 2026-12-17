import assert from 'node:assert/strict';
import test from 'node:test';
import { bindDialogDismiss } from '../public/dialog-dismiss.js';

class Dialog extends EventTarget {
  open = true;
  returnValue = 'clear';
  getBoundingClientRect() { return { left: 10, top: 10, right: 110, bottom: 110 }; }
  close(value) { this.returnValue = value; this.open = false; this.dispatchEvent(new Event('close')); }
}
function pointer(dialog, type, x, y, options = {}) {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, { clientX: x, clientY: y, button: 0, isPrimary: true, ...options });
  dialog.dispatchEvent(event);
}
function backdrop(dialog) {
  pointer(dialog, 'pointerdown', 1, 1);
  pointer(dialog, 'click', 1, 1);
}

test('backdrop dismisses as cancellation and never leaves a destructive confirmation selected', () => {
  const dialog = new Dialog();
  bindDialogDismiss({ querySelectorAll: () => [dialog] });
  let cancelled = 0;
  dialog.addEventListener('cancel', () => cancelled++);
  backdrop(dialog);
  assert.equal(dialog.open, false);
  assert.equal(dialog.returnValue, '');
  assert.equal(cancelled, 1);
});

test('dragging between dialog and backdrop, a cancelled pointer, or secondary mouse click keeps it open', () => {
  const dialog = new Dialog();
  bindDialogDismiss({ querySelectorAll: () => [dialog] });
  pointer(dialog, 'pointerdown', 50, 50);
  pointer(dialog, 'click', 1, 1);
  pointer(dialog, 'pointerdown', 1, 1);
  pointer(dialog, 'click', 50, 50);
  pointer(dialog, 'pointerdown', 1, 1);
  pointer(dialog, 'pointercancel', 1, 1);
  pointer(dialog, 'click', 1, 1);
  pointer(dialog, 'pointerdown', 1, 1, { button: 2 });
  pointer(dialog, 'click', 1, 1, { button: 2 });
  assert.equal(dialog.open, true);
});

test('a cancel handler may veto backdrop dismissal', () => {
  const dialog = new Dialog();
  bindDialogDismiss({ querySelectorAll: () => [dialog] });
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  backdrop(dialog);
  assert.equal(dialog.open, true);
});
