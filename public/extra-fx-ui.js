import { FX_CONTROLS, FX_SELECTS } from './fx-options.js';
import { EXTRA_FX } from './fx-presets.js';

// Canvas curves are illustrative response displays; sound is produced by the Web Audio rack.
export function makeExtraEffects() {
  const rack = document.querySelector('.fx-rack');
  for (const [key, definition] of Object.entries(EXTRA_FX)) {
    const card = document.createElement('article');
    card.className = 'fx-card';
    card.id = 'plugin-' + key;
    card.hidden = true;
    const title = document.createElement('h3');
    title.textContent = definition.title;
    const graph = document.createElement('canvas');
    graph.id = 'extra-curve-' + key;
    graph.className = 'fx-curve fx-display';
    graph.width = 640;
    graph.height = 256;
    graph.setAttribute('role', 'img');
    graph.setAttribute('aria-label', definition.title + ' response illustration');
    const hint = document.createElement('p');
    hint.className = 'fx-hint';
    hint.textContent = definition.description;
    const controls = document.createElement('div');
    controls.className = 'fx-controls';
    appendControls(controls, definition.fields, definition.select ? [definition.select] : []);
    card.append(title, graph, hint, controls);
    rack.append(card);
  }
  for (const [key, fields] of Object.entries(FX_CONTROLS)) {
    appendControls(rack.querySelector('#plugin-' + key + ' .fx-controls'), fields, FX_SELECTS[key] ?? []);
  }
}

function appendControls(controls, fields, selects) {
    for (const [field, label, options] of selects) {
      const wrapper = document.createElement('label');
      wrapper.textContent = label + ' ';
      const input = document.createElement('select');
      input.id = 'fx-' + field;
      input.setAttribute('aria-label', label);
      input.replaceChildren(...options.map(([value, name]) => new Option(name, value)));
      wrapper.append(input);
      controls.append(wrapper);
    }
    for (const [field, label, min, max, step, unit] of fields) {
      const wrapper = document.createElement('label');
      wrapper.append(label + ' ');
      const input = document.createElement('input');
      input.type = 'number';
      input.inputMode = 'decimal';
      input.id = 'fx-' + field;
      input.min = min;
      input.max = max;
      input.step = step;
      const suffix = document.createElement('span');
      suffix.textContent = unit;
      wrapper.append(input, suffix);
      controls.append(wrapper);
    }

}

export function drawExtraEffects(fx) {
  const color = getComputedStyle(document.documentElement);
  for (const [key] of Object.entries(EXTRA_FX)) {
    const canvas = document.getElementById('extra-curve-' + key);
    if (!canvas.offsetWidth) continue;
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = color.getPropertyValue('--scope-grid').trim();
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * width / 4, 0); ctx.lineTo(i * width / 4, height); ctx.stroke();
    }
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(0, i * height / 4); ctx.lineTo(width, i * height / 4); ctx.stroke();
    }
    const filterResponse = key === 'filter' ? filterCurve(fx, width) : null;
    ctx.beginPath();
    ctx.strokeStyle = color.getPropertyValue('--scope-trace').trim();
    ctx.lineWidth = 3;
    for (let i = 0; i <= width; i++) {
      const x = i / width;
      let y = .5;
      if (key === 'filter') {
        y = .5 - filterResponse[i] / 96;
      } else if (key === 'bitcrusher') {
        const steps = 2 ** (fx.crushBits - 1);
        const input = 2 * x - 1;
        const driven = Math.max(-1, Math.min(1, input * 10 ** (fx.crushDrive / 20)));
        const wet = Math.round(driven * steps) / steps * 10 ** (fx.crushOutput / 20);
        y = .5 - (input * (1 - fx.crushMix / 100) + wet * fx.crushMix / 100) / 2;
      } else if (key === 'limiter') {
        const input = x * 60 - 60;
        const gain = input + fx.limiterInput;
        let output = Math.min(gain, fx.limiterThreshold) + Math.max(0, gain - fx.limiterThreshold) / 20;
        if (fx.limiterMode === 'ceiling') output = Math.min(output, fx.limiterCeiling);
        y = -(fx.limiterOn ? output : input) / 60;
      } else {
        const rate = key === 'chorus' ? fx.chorusRate : key === 'phaser' ? fx.phaserRate : fx.tremoloRate;
        const depth = key === 'chorus' ? fx.chorusDepth / 10 : key === 'phaser' ? fx.phaserDepth / 100 : fx.tremoloDepth / 100;
        const t = x * rate;
        const cycle = t % 1;
        const sine = Math.sin(t * Math.PI * 2);
        const wave = key !== 'tremolo' ? sine : ({
          sine, triangle: 1 - 4 * Math.abs(((cycle + .25) % 1) - .5),
          square: cycle < .5 ? 1 : -1, sawtooth: 2 * ((cycle + .5) % 1) - 1,
        }[fx.tremoloWave]);
        y = .5 - wave * depth * (key === 'tremolo' ? fx.tremoloMix / 100 : 1) * .4;
      }
      if (fx.bypassed?.[key]) y = key === 'bitcrusher' || key === 'limiter' ? 1 - x : .5;
      y = Math.max(.03, Math.min(.97, y));
      if (i === 0) ctx.moveTo(i, y * height); else ctx.lineTo(i, y * height);
    }
    ctx.stroke();
  }
}

let responseContext, filter;
function filterCurve(fx, width) {
  responseContext ??= new OfflineAudioContext(1, 1, 48000);
  filter ??= responseContext.createBiquadFilter();
  filter.type = fx.filterType;
  filter.frequency.value = fx.filterFrequency;
  filter.Q.value = fx.filterQ;
  const frequencies = Float32Array.from({ length: width + 1 }, (_, i) => 20 * 1000 ** (i / width));
  const mag = new Float32Array(width + 1), phase = new Float32Array(width + 1);
  filter.getFrequencyResponse(frequencies, mag, phase);
  const wet = fx.filterMix / 100;
  return mag.map((m, i) => {
    const poles = fx.filterSlope === 24 ? 2 : 1;
    const gain = m ** poles * wet;
    return 20 * Math.log10(Math.max(.00001, Math.hypot(1 - wet + gain * Math.cos(phase[i] * poles), gain * Math.sin(phase[i] * poles))));
  });
}
