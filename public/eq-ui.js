import { bandActive, eqBands, eqHasGain, eqHasQ, eqHasSlope, EQ_TYPES, EQ_LABELS, EQ_BANDS, setBandNode } from './eq.js';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const W = 720, H = 290, L = 46, R = 700, T = 18, B = 256;
const xFor = (hz) => L + Math.log(hz / 20) / Math.log(1000) * (R - L);
const hzFor = (x) => 20 * 1000 ** clamp((x - L) / (R - L), 0, 1);
const yFor = (db) => T + (24 - clamp(db, -30, 24)) / 54 * (B - T);
const dbFor = (y) => clamp(24 - (y - T) / (B - T) * 54, -18, 18);
const colors = ['#ef866c', '#edac6f', '#ded570', '#9dde9a', '#74d9d2', '#84b2f8', '#c79ded', '#ed90bc'];

export function connectEq({ read, write, spectrum }) {
  const panel = document.getElementById('plugin-eq');
  const canvas = panel.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const controls = panel.querySelector('.eq-controls');
  const tabs = panel.querySelector('.eq-bands');
  const analyzer = panel.querySelector('.eq-analyzer');
  let selected = 3, drag, frame, showSpectrum = true;
  let responseContext, responseNodes, responseKey, responseRate, curve;
  const frequencies = Float32Array.from({ length: 401 }, (_, i) => 20 * 1000 ** (i / 400));
  const magnitude = new Float32Array(frequencies.length), phase = new Float32Array(frequencies.length);

  function getCurve(fx, bands, sampleRate) {
    const key = JSON.stringify([bands, Boolean(fx.bypassed?.eq), sampleRate]);
    if (responseKey === key) return curve;
    responseKey = key;
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
    if (!Offline) return [];
    if (!responseContext || responseRate !== sampleRate) {
      responseRate = sampleRate;
      responseContext = new Offline(1, 1, sampleRate);
      responseNodes = Array.from({ length: EQ_BANDS * 2 }, () => responseContext.createBiquadFilter());
    }
    curve = new Float32Array(frequencies.length);
    if (fx.bypassed?.eq) return curve;
    bands.forEach((band, i) => {
      if (!bandActive(band)) return;
      for (let stage = 0; stage < (eqHasSlope(band.type) && band.slope === 24 ? 2 : 1); stage++) {
        const node = responseNodes[i * 2 + stage];
        setBandNode(node, band, sampleRate, undefined, stage);
        node.getFrequencyResponse(frequencies, magnitude, phase);
        for (let j = 0; j < curve.length; j++) curve[j] += 20 * Math.log10(Math.max(1e-8, magnitude[j]));
      }
    });
    return curve;
  }

  function draw() {
    frame = undefined;
    if (!canvas.offsetWidth) return;
    const fx = read(), bands = eqBands(fx);
    const fft = showSpectrum ? spectrum() : null;
    const palette = getComputedStyle(document.documentElement);
    const ink = palette.getPropertyValue('--scope-ink').trim();
    ctx.clearRect(0, 0, W, H);
    ctx.font = '12px monospace';
    ctx.fillStyle = ink;
    ctx.strokeStyle = palette.getPropertyValue('--scope-grid').trim();
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const f of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
      const x = xFor(f);
      ctx.moveTo(x, T); ctx.lineTo(x, B);
      ctx.textAlign = f === 20000 ? 'right' : 'center';
      ctx.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x, B + 22);
    }
    for (const db of [-24, -12, 0, 12, 24]) {
      const y = yFor(db);
      ctx.moveTo(L, y); ctx.lineTo(R, y);
      ctx.textAlign = 'right'; ctx.fillText(db > 0 ? '+' + db : String(db), L - 8, y + 4);
    }
    ctx.stroke();
    if (fft) {
      ctx.beginPath(); ctx.moveTo(L, B);
      frequencies.forEach((f, i) => {
        const bin = Math.round(f * fft.values.length * 2 / fft.sampleRate);
        const value = fft.values[bin] ?? -100;
        ctx.lineTo(xFor(f), T + (1 - clamp((value + 96) / 86, 0, 1)) * (B - T));
      });
      ctx.lineTo(R, B); ctx.closePath();
      ctx.globalAlpha = .22;
      ctx.fillStyle = palette.getPropertyValue('--scope-trace').trim(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = palette.getPropertyValue('--scope-trace').trim();
    ctx.lineWidth = 2.5; ctx.beginPath();
    getCurve(fx, bands, fft?.sampleRate ?? 48000).forEach((db, i) => {
      if (!Number.isFinite(db)) return;
      const x = xFor(frequencies[i]), y = yFor(db);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    bands.forEach((band, i) => {
      const x = xFor(band.frequency), y = yFor(eqHasGain(band.type) ? band.gain : 0);
      ctx.globalAlpha = band.enabled ? 1 : .45;
      ctx.fillStyle = colors[i]; ctx.beginPath();
      ctx.arc(x, y, i === selected ? 11 : 8, 0, 2 * Math.PI); ctx.fill();
      ctx.fillStyle = '#202329'; ctx.textAlign = 'center'; ctx.fillText(String(i + 1), x, y + 4);
    });
    ctx.globalAlpha = 1;
  }
  function schedule() { if (frame === undefined) frame = requestAnimationFrame(draw); }
  function change(patch, index = selected) {
    const bands = eqBands(read());
    if (Object.entries(patch).every(([name, value]) => bands[index][name] === value)) return;
    write({ eqBands: bands.map((band, i) => i === index ? { ...band, ...patch } : band) });
    sync();
  }
  const buttons = Array.from({ length: EQ_BANDS }, (_, i) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'secondary';
    button.textContent = String(i + 1); button.style.setProperty('--band-color', colors[i]);
    button.setAttribute('aria-label', 'EQ band ' + (i + 1));
    button.addEventListener('click', () => { selected = i; sync(); });
    tabs.append(button);
    return button;
  });
  const power = panel.querySelector('.eq-band-enable');
  power.addEventListener('click', () => change({ enabled: !eqBands(read())[selected].enabled }));
  const type = controls.querySelector('select[name=type]');
  type.replaceChildren(...EQ_TYPES.map((name, i) => new Option(EQ_LABELS[i], name)));
  type.addEventListener('change', () => change({ type: type.value, enabled: true }));
  const slope = controls.querySelector('select[name=slope]');
  slope.addEventListener('change', () => change({ slope: Number(slope.value), enabled: true }));
  const values = [...controls.querySelectorAll('input')];
  for (const input of values) input.addEventListener('change', () => {
    if (input.value && input.validity.valid) change({ [input.name]: Number(input.value), enabled: true });
    sync();
  });

  function sync() {
    const bands = eqBands(read()), band = bands[selected];
    buttons.forEach((button, i) => {
      button.setAttribute('aria-pressed', i === selected);
      button.classList.toggle('band-active', bands[i].enabled);
    });
    power.setAttribute('aria-pressed', band.enabled);
    power.textContent = band.enabled ? 'Band on' : 'Band off';
    type.value = band.type;
    slope.value = band.slope;
    slope.disabled = !eqHasSlope(band.type);
    for (const input of values) {
      input.value = band[input.name];
      input.disabled = input.name === 'gain' ? !eqHasGain(band.type) : input.name === 'q' && !eqHasQ(band.type);
    }
    schedule();
  }
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return [(event.clientX - rect.left) * W / rect.width, (event.clientY - rect.top) * H / rect.height];
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    const [x, y] = point(event);
    const nearest = eqBands(read()).map((band, i) =>
      [i, Math.hypot(x - xFor(band.frequency), y - yFor(eqHasGain(band.type) ? band.gain : 0))]).sort((a, b) => a[1] - b[1])[0];
    if (nearest[1] > 24) return;
    selected = nearest[0];
    drag = { id: event.pointerId, x, y };
    canvas.setPointerCapture(event.pointerId);
    sync();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    const [x, y] = point(event);
    if (Math.hypot(x - drag.x, y - drag.y) < 2) return;
    const band = eqBands(read())[selected];
    change({ frequency: Math.round(hzFor(x)), ...(eqHasGain(band.type) ? { gain: Math.round(dbFor(y) * 10) / 10 } : {}), enabled: true });
  });
  canvas.addEventListener('lostpointercapture', () => { drag = undefined; });
  analyzer.addEventListener('click', () => {
    showSpectrum = !showSpectrum;
    analyzer.setAttribute('aria-pressed', showSpectrum);
    if (!showSpectrum) spectrum(false);
    schedule();
  });
  return { sync, schedule, analyzerOn: () => showSpectrum };
}
