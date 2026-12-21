import { HIT_FIELDS, hitOptions } from './creative.js?v=studio.1';

export function editHitDialog(getName, onChange) {
  const dialog = document.getElementById('hit-card');
  const form = dialog.querySelector('form.creative-fields');
  let commit;
  form.addEventListener('input', () => form.elements.cycle.setCustomValidity(''));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!commit || !form.reportValidity()) return;
    const numbers = Object.fromEntries([...form.querySelectorAll('input')].map((field) => [field.name, field.valueAsNumber]));
    if (numbers.cycle > numbers.every) {
      form.elements.cycle.setCustomValidity('Choose a pass within the repeat interval.');
      form.reportValidity();
      return;
    }
    const write = commit;
    dialog.close();
    commit = undefined;
    write({ ...hitOptions(numbers), velocity: numbers.velocity, repeats: numbers.repeats });
    onChange();
  });
  dialog.addEventListener('close', () => { commit = undefined; });
  return (pad, options, apply, sliceCount = 0) => {
    if (dialog.open) return;
    commit = apply;
    form.elements.cycle.setCustomValidity('');
    dialog.querySelector('output').textContent = getName(pad);
    for (const [name, [, , fallback]] of Object.entries(HIT_FIELDS)) form.elements[name].value = options?.[name] ?? fallback;
    form.elements.velocity.value = options?.velocity ?? 100;
    form.elements.repeats.value = options?.repeats ?? 1;
    form.elements.sliceIndex.max = sliceCount;
    form.elements.sliceIndex.disabled = !sliceCount;
    if (!sliceCount) form.elements.sliceIndex.value = 0;
    form.elements.sliceIndex.closest('label').hidden = !sliceCount;
    dialog.showModal();
  };
}

// Bind once to the editor grid: new cells are rendered during edits or playback.
export function bindHitCard(root, selector, open) {
  let press, timer;
  let swallowUntil = 0;
  const cancel = () => { clearTimeout(timer); press = null; };
  root.addEventListener('contextmenu', (event) => {
    const cell = event.target.closest(selector);
    if (!cell) return;
    if (open(cell)) { event.preventDefault(); cancel(); }
  });
  root.addEventListener('pointerdown', (event) => {
    const cell = event.target.closest(selector);
    if (!cell || event.pointerType !== 'touch' || !event.isPrimary) { cancel(); return; }
    press = event;
    timer = setTimeout(() => {
      if (cell.isConnected && open(cell)) swallowUntil = performance.now() + 650;
      cancel();
    }, 470);
  });
  root.addEventListener('pointermove', (event) => {
    if (press && Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > 8) cancel();
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(name, cancel);
  root.addEventListener('click', (event) => {
    if (!event.detail || performance.now() > swallowUntil) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    swallowUntil = 0;
  }, true);
}
