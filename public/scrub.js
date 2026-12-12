export function scrubValue(start, distance, minimum, maximum, step = 1, pixels = 5) {
  const movement = Math.trunc(distance / pixels) * step;
  const snapped = Math.round((start + movement) / step) * step;
  return Math.min(maximum, Math.max(minimum, Number(snapped.toFixed(8))));
}

// Use a real numeric input so that typing, the keyboard, and assistive technology all use the same value.
export function bindScrub(input, readValue, pixels = 5) {
  let gesture;
  input.classList.add('scrubbable');
  input.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || gesture) return;
    event.preventDefault();
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, start: readValue(), axis: null };
    input.setPointerCapture(event.pointerId);
  });
  input.addEventListener('pointermove', (event) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = gesture.y - event.clientY;
    if (!gesture.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < pixels) return;
      gesture.axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
      // A touch field can receive focus on pointer down. Close the keyboard during a drag.
      if (document.activeElement === input) input.blur();
      input.classList.add('scrubbing');
    }
    const value = scrubValue(gesture.start, gesture.axis === 'y' ? dy : dx,
      Number(input.min), Number(input.max), Number(input.step) || 1, pixels);
    if (String(value) !== input.value) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  const finish = (event) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dragged = gesture.axis !== null;
    gesture = null;
    input.classList.remove('scrubbing');
    if (dragged) {
      if (event.cancelable) event.preventDefault();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };
  // Prevent the click after a drag from putting the caret back into the field.
  let suppressClick = false;
  input.addEventListener('pointerdown', () => { suppressClick = false; });
  input.addEventListener('pointerup', (event) => {
    if (!gesture || event.pointerId !== gesture.id) return;
    suppressClick = Boolean(gesture?.axis);
    finish(event);
    if (!suppressClick) {
      input.focus();
      input.select();
    }
  });
  input.addEventListener('pointercancel', finish);
  input.addEventListener('lostpointercapture', finish);
  input.addEventListener('click', (event) => {
    if (suppressClick) {
      event.preventDefault();
      suppressClick = false;
      input.blur();
    }
  });
  input.addEventListener('contextmenu', (event) => { if (gesture) event.preventDefault(); });
}
