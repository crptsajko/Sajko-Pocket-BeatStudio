// Range controls declare their new-project value in data-reset (or their HTML value attribute).
export function connectRangeReset(root = document) {
  let down;
  let lastTap;
  function reset(input) {
    if (!(input instanceof HTMLInputElement) || input.type !== 'range' || input.disabled) return;
    const initial = input.dataset.reset ?? input.getAttribute('value');
    if (initial === null || initial === undefined) return;
    input.value = initial;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  root.addEventListener('dblclick', (event) => reset(event.target));
  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !(event.target instanceof HTMLInputElement) || event.target.type !== 'range') return;
    down = { input: event.target, id: event.pointerId, x: event.clientX, y: event.clientY };
  }, true);
  root.addEventListener('pointerup', (event) => {
    if (!down || down.id !== event.pointerId) return;
    const tap = down;
    down = undefined;
    if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 10) { lastTap = undefined; return; }
    const now = performance.now();
    if (lastTap?.input === tap.input && now - lastTap.time < 450) {
      lastTap = undefined;
      reset(tap.input);
    } else lastTap = { input: tap.input, time: now };
  }, true);
  root.addEventListener('pointercancel', () => { down = undefined; lastTap = undefined; }, true);
}
