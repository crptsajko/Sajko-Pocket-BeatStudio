import { DEFAULT_FX, editFx, fxReader } from './mix.js?v=mixer.2';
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
    const label = document.createElement('label');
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
    const output = document.createElement('span');
    output.className = 'pad-knob-value';
    dial.append(input);
    label.append(name, dial, output);
    container.append(label);

    function paint(value) {
      const display = key === 'pan' ? value === 0 ? 'Center' : Math.abs(value) + (value < 0 ? '% L' : '% R') : value + unit;
      output.textContent = display;
      input.setAttribute('aria-valuetext', display);
      dial.style.setProperty('--knob-angle', ((value - min) / (max - min) * 270 - 135) + 'deg');
    }
    let drag;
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
      onChange(pad, key);
    });
    return () => {
      const pad = getPad();
      input.value = fx ? fxReader(project, pad)[key] ?? DEFAULT_FX[key] : project.settings[pad][key];
      paint(Number(input.value));
    };
  });
  return () => knobs.forEach((refresh) => refresh());
}
