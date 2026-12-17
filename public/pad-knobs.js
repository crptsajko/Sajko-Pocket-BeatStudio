import { DEFAULT_FX, editFx, fxReader } from './mix.js?v=fx.1';
import { defaultPadSettings } from './banks.js';

const controls = [
  ['pitch', 'Pitch', -24, 24, ' st', false],
  ['volume', 'Level', 0, 100, '%', false],
  ['pan', 'Pan', -100, 100, '%', false],
  ['saturation', 'Drive', 0, 100, '%', true],
  ['delayMix', 'Echo', 0, 100, '%', true],
  ['reverbMix', 'Reverb', 0, 100, '%', true],
];

export function connectPadKnobs({ container, project, getPad, onChange }) {
  const knobs = controls.map(([key, name, min, max, unit, fx]) => {
    const label = document.createElement('div');
    label.className = 'pad-knob';
    const dial = document.createElement('span');
    dial.className = 'pad-knob-dial';
    const input = document.createElement('input');
    input.type = 'range';
    input.name = key;
    input.min = min;
    input.max = max;
    input.step = 1;
    input.dataset.reset = fx ? DEFAULT_FX[key] : defaultPadSettings()[key];
    input.setAttribute('aria-label', name);
    const field = document.createElement('span');
    field.className = 'pad-knob-value';
    const number = document.createElement('input');
    number.type = 'number';
    number.inputMode = min < 0 ? 'text' : 'numeric';
    number.min = min;
    number.max = max;
    number.step = 1;
    number.setAttribute('aria-label', name + ' value' + (key === 'pan' ? ', negative is left and positive is right' : ''));
    const suffix = document.createElement('span');
    suffix.textContent = unit.trim();
    suffix.setAttribute('aria-hidden', 'true');
    field.append(number, suffix);
    dial.append(input);
    label.append(name, dial, field);
    container.append(label);

    function paint(value) {
      const display = key === 'pan' ? value === 0 ? 'Center' : Math.abs(value) + (value < 0 ? '% L' : '% R') : value + unit;
      input.setAttribute('aria-valuetext', display);
      dial.style.setProperty('--knob-angle', ((value - min) / (max - min) * 270 - 135) + 'deg');
    }
    let drag;
    let editingPad = null;
    const showNumber = () => { number.value = input.value; };
    number.addEventListener('focus', () => { editingPad = getPad(); });
    function commitNumber() {
      if (editingPad === null || editingPad !== getPad()) { showNumber(); return; }
      const value = number.valueAsNumber;
      if (!Number.isFinite(value)) { showNumber(); return; }
      const next = Math.round(Math.max(min, Math.min(max, value)));
      if (next !== Number(input.value)) {
        input.value = next;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
      showNumber();
    }
    number.addEventListener('change', commitNumber);
    number.addEventListener('blur', () => { commitNumber(); editingPad = null; });
    number.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); number.blur(); }
      if (event.key === 'Escape') { showNumber(); number.blur(); }
    });
    input.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      input.focus({ preventScroll: true });
      input.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, pad: getPad(), x: event.clientX, y: event.clientY, start: Number(input.value) };
    });
    input.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId || drag.pad !== getPad()) return;
      const dx = event.clientX - drag.x;
      const dy = drag.y - event.clientY;
      const delta = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
      const next = Math.round(Math.max(min, Math.min(max, drag.start + delta * (max - min) / 150)));
      if (next === Number(input.value)) return;
      input.value = next;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      input.addEventListener(type, (event) => { if (drag?.id === event.pointerId) drag = null; });
    }
    input.addEventListener('input', () => {
      const pad = getPad();
      const value = Number(input.value);
      if (fx) editFx(project, pad, key, value);
      else project.settings[pad][key] = value;
      paint(value);
      showNumber();
      onChange(pad, key);
    });
    return () => {
      const pad = getPad();
      input.value = fx ? fxReader(project, pad)[key] ?? DEFAULT_FX[key] : project.settings[pad][key];
      paint(Number(input.value));
      if (editingPad !== pad) { showNumber(); editingPad = null; }
    };
  });
  return () => knobs.forEach((refresh) => refresh());
}
