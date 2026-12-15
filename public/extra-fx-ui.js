import { EXTRA_FX } from './fx-presets.js';

// Canvas curves are illustrative response displays; sound is produced by the Web Audio rack.
export function makeExtraEffects() {
  const list = document.querySelector('.fx-list');
  const rack = document.querySelector('.fx-rack');
  let index = list.children.length;
  for (const [key, definition] of Object.entries(EXTRA_FX)) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.dataset.fx = key;
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'plugin-' + key);
    const number = document.createElement('span');
    number.textContent = String(++index).padStart(2, '0');
    button.append(number, ' ' + definition.title + ' ', document.createElement('small'));
    li.append(button);
    list.append(li);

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
    if (definition.select) {
      const [field, label, options] = definition.select;
      const wrapper = document.createElement('label');
      wrapper.textContent = label + ' ';
      const input = document.createElement('select');
      input.id = 'fx-' + field;
      input.setAttribute('aria-label', label);
      input.replaceChildren(...options.map(([value, name]) => new Option(name, value)));
      wrapper.append(input);
      controls.append(wrapper);
    }
    for (const [field, label, min, max, step, unit] of definition.fields) {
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
    card.append(title, graph, hint, controls);
    rack.append(card);
  }
  const order = ['eq', 'filter', 'bitcrusher', 'compressor', 'saturation', 'chorus', 'phaser', 'tremolo', 'delay', 'reverb', 'limiter'];
  order.forEach((key, position) => {
    const button = list.querySelector('[data-fx="' + key + '"]');
    button.querySelector('span').textContent = String(position + 1).padStart(2, '0');
    list.append(button.parentElement);
  });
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
    ctx.beginPath();
    ctx.strokeStyle = color.getPropertyValue('--scope-trace').trim();
    ctx.lineWidth = 3;
    for (let i = 0; i <= width; i++) {
      const x = i / width;
      let y = .5;
      if (key === 'eq') {
        const bass = fx.eqLow / 24 * Math.exp(-(((x - .15) / .2) ** 2));
        const mid = fx.eqMid / 24 * Math.exp(-(((x - .5) / .17) ** 2));
        const high = fx.eqHigh / 24 * Math.exp(-(((x - .85) / .2) ** 2));
        y -= bass + mid + high;
      } else if (key === 'filter') {
        const cut = Math.log(fx.filterFrequency / 80) / Math.log(16000 / 80);
        const attenuation = (1 / (1 + Math.exp(-(x - cut) * 20))) * fx.filterMix / 100;
        y = fx.filterType === 'highpass' ? .15 + (fx.filterMix / 100 - attenuation) * .7 :
          fx.filterType === 'bandpass' ? .85 - Math.exp(-(((x - cut) / .12) ** 2)) * .7 * fx.filterMix / 100 :
            .15 + attenuation * .7;
      } else if (key === 'bitcrusher') {
        const steps = 2 ** Math.min(6, fx.crushBits - 3);
        const quantized = Math.round((1 - x) * steps) / steps;
        y = (1 - fx.crushMix / 100) * (1 - x) + fx.crushMix / 100 * quantized;
      } else if (key === 'limiter') {
        const ceiling = .12 + (-fx.limiterThreshold / 24) * .4;
        y = fx.limiterOn ? Math.max(ceiling, 1 - x) : 1 - x;
      } else {
        const rate = key === 'chorus' ? fx.chorusRate : key === 'phaser' ? fx.phaserRate : fx.tremoloRate;
        const depth = key === 'chorus' ? fx.chorusDepth / 10 : key === 'phaser' ? fx.phaserDepth / 100 : fx.tremoloDepth / 100;
        y = .5 - Math.sin(x * Math.PI * 2 * rate) * depth * .4;
      }
      y = Math.max(.03, Math.min(.97, y));
      if (i === 0) ctx.moveTo(i, y * height); else ctx.lineTo(i, y * height);
    }
    ctx.stroke();
  }
}
