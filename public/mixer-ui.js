import { BANKS, padLabel, padSlots } from './banks.js';
import { bindScrub, scrubValue } from './scrub.js';
import { COMPRESSORS, ROOMS, DEFAULT_FX, fxReader, editFx, compressorControls, reverbLength } from './mix.js';

import { connectCurves } from './fx-curves.js';

const numericFx = ['saturation', 'satBias', 'satMix', 'delayMix', 'delayTime', 'delayFeedback', 'delayTone', 'reverbMix', 'reverbTail', 'reverbPre'];
const compKeys = ['threshold', 'ratio', 'knee', 'attack', 'release', 'makeup'];
export function connectMixer({ project, getBank, getPad, getName, selectPad, openEffects, onchange, transport }) {
  const $ = (id) => document.getElementById(id);
  let master = false;
  let interval;

  function numeric(input, getValue, setValue, pixels = 5, commitOnly = false) {
    function update(final) {
      if (!input.value && !final) return;
      if (!final && !input.validity.valid) return;
      const value = input.value ? scrubValue(Number(input.value), 0, Number(input.min), Number(input.max), Number(input.step) || 1) : getValue();
      setValue(value);
      if (final) input.value = value;
    }
    bindScrub(input, getValue, pixels);
    if (!commitOnly) input.addEventListener('input', () => update(false));
    input.addEventListener('change', () => update(true));
  }

  let visiblePage;
  function renderFaders() {
    $('fader-bank').textContent = 'Bank ' + BANKS[getBank()] + ' · 16 pad channels';
    const channels = $('fader-channels');
    const scroll = channels.scrollLeft;
    const fragments = document.createDocumentFragment();
    for (const pad of padSlots(getBank())) {
      const strip = document.createElement('div');
      strip.className = 'fader-strip';
      strip.classList.toggle('selected-strip', pad === getPad());
      buildStrip(strip, pad);
      fragments.append(strip);
    }
    channels.replaceChildren(fragments);
    channels.scrollLeft = scroll;
    buildStrip($('fader-master'), 'master');
  }

  function buildStrip(container, pad) {
    const main = pad === 'master';
    const name = main ? 'Master' : padLabel(pad);
    const state = main ? project : project.settings[pad];
    const key = main ? 'master' : 'volume';
    const title = document.createElement(main ? 'strong' : 'button');
    title.textContent = name;
    if (!main) {
      title.type = 'button';
      title.className = 'secondary';
      title.setAttribute('aria-pressed', pad === getPad());
      title.addEventListener('click', () => {
        selectPad(pad);
        if (visiblePage === 'mixer') $('fader-channels').querySelector('.selected-strip button')?.focus({ preventScroll: true });
      });
    }
    const subtitle = document.createElement('span');
    subtitle.className = 'fader-name';
    subtitle.textContent = main ? 'Output' : getName(pad);
    subtitle.title = subtitle.textContent;
    const track = document.createElement('div');
    track.className = 'fader-track';
    const slider = document.createElement('input');
    slider.min = 0;
    slider.max = 100;
    slider.type = 'range';
    slider.setAttribute('aria-label', name + ' fader');
    slider.setAttribute('aria-orientation', 'vertical');
    slider.value = state[key];
    track.append(slider);
    if (main) {
      const meter = document.createElement('meter');
      meter.id = 'fader-peak';
      meter.max = 1;
      meter.value = 0;
      meter.setAttribute('aria-label', 'Master peak');
      track.append(meter);
    }
    const level = document.createElement('output');
    level.className = 'fader-level';
    const format = (gain) => +gain > 0 ? (20 * Math.log10(gain / 100)).toFixed(1) + ' dB' : '−∞ dB';
    const syncLevel = () => {
      slider.value = state[key];
      level.value = format(state[key]);
      slider.setAttribute('aria-valuetext', level.value);
    };
    syncLevel();
    const setLevel = (value) => {
      state[key] = value;
      syncLevel();
      if (main) transport.setMaster();
      else transport.updateMix(pad);
      onchange(pad);
    };
    slider.addEventListener('input', () => {
      setLevel(Number(slider.value));
      if (main) $('fader-master-level').value = project.master;
    });
    const bottom = document.createElement('div');
    bottom.className = 'fader-actions';
    function field(label, key, min, max, write) {
      const input = document.createElement('input');
      input.type = 'number';
      input.inputMode = min < 0 ? 'decimal' : 'numeric';
      input.min = min;
      input.max = max;
      input.value = state[key];
      input.setAttribute('aria-label', name + ' ' + label.toLowerCase());
      numeric(input, () => state[key], write);
      const wrapper = document.createElement('label');
      wrapper.append(label + ' ', input);
      bottom.append(wrapper);
      return input;
    }
    if (main) {
      field('Level', 'master', 0, 100, setLevel).id = 'fader-master-level';
      const peak = document.createElement('output');
      peak.id = 'fader-peak-value';
      peak.setAttribute('aria-label', 'Master output in dBFS');
      peak.setAttribute('aria-live', 'off');
      peak.textContent = '−∞ dBFS';
      bottom.append(peak);
    } else {
      field('Pan', 'pan', -100, 100, (value) => { state.pan = value; transport.updateMix(pad); onchange(pad); });
      field('Pitch', 'pitch', -24, 24, (value) => { state.pitch = value; onchange(pad); });
      for (const [route, mark] of [['mute', 'M'], ['solo', 'S']]) {
        const toggle = document.createElement('button');
        toggle.className = 'secondary';
        toggle.type = 'button';
        toggle.textContent = mark;
        toggle.setAttribute('aria-label', name + ' ' + route);
        toggle.setAttribute('aria-pressed', Boolean(state[route]));
        toggle.addEventListener('click', () => {
          state[route] = !state[route];
          toggle.setAttribute('aria-pressed', state[route]);
          transport.updateMix('routing');
          onchange(pad);
        });
        bottom.append(toggle);
      }
    }
    const effects = document.createElement('button');
    effects.className = 'secondary';
    effects.type = 'button';
    effects.textContent = 'FX';
    effects.setAttribute('aria-label', name + ' effects');
    effects.addEventListener('click', () => openEffects(pad));
    bottom.append(effects);
    container.replaceChildren(title, subtitle, track, level, bottom);
  }

  const target = () => master ? 'master' : getPad();
  const read = () => ({ ...DEFAULT_FX, ...fxReader(project, target()) });
  function write(changes) {
    const scope = target();
    const old = fxReader(project, scope);
    const edits = Object.entries(changes).filter(([key, value]) => old[key] !== value);
    if (!edits.length) return;
    for (const [key, value] of edits) editFx(project, scope, key, value);
    transport.updateMix(scope);
    onchange(scope);
  }
  function writeCompressor(changes) {
    const current = compressorControls(read());
    if (read().compressor === 'custom' && Object.keys(changes).every((key) => changes[key] === current[key])) return;
    write({ comp: { ...current, ...changes }, compressor: 'custom' });
  }

  $('fx-compressor').replaceChildren(new Option('Off', 'off'), ...Object.entries(COMPRESSORS)
    .map(([key, value]) => new Option(value.name, key)), new Option('Custom', 'custom'));
  $('fx-reverb').replaceChildren(...Object.entries(ROOMS).map(([key, value]) => new Option(value.name, key)));
  const drawCurves = connectCurves({ read, write, writeCompressor, sync: () => renderEffects() });
  const getFx = (key) => key === 'reverbTail' ? reverbLength(read()) : read()[key];
  for (const key of numericFx) {
    numeric($('fx-' + key), () => getFx(key), (value) => {
      write({ [key]: value });
      drawCurves();
    }, ['delayTime', 'reverbPre'].includes(key) ? 2 : 5, key === 'reverbTail');
  }
  for (const key of compKeys) {
    numeric($('fx-' + key), () => compressorControls(read())[key], (value) => {
      writeCompressor({ [key]: value });
      $('fx-compressor').value = 'custom';
      drawCurves();
    }, key === 'attack' || key === 'release' ? 2 : 4);
  }
  for (const key of ['compressor', 'reverb', 'satShape']) $('fx-' + key).addEventListener('change', (event) => {
    const value = event.target.value;
    if (key === 'reverb') write({ reverb: value, reverbTail: undefined });
    else if (key === 'compressor' && value === 'custom' && !read().comp) writeCompressor({});
    else write({ [key]: value });
    renderEffects();
  });

  function renderEffects() {
    $('fx-pad').setAttribute('aria-pressed', !master);
    $('fx-master').setAttribute('aria-pressed', master);
    $('fx-target-name').textContent = master ? 'Master output' : padLabel(getPad()) + ' · ' + getName(getPad());
    for (const key of [...numericFx, 'compressor', 'reverb', 'satShape']) $('fx-' + key).value = getFx(key);
    const comp = compressorControls(read());
    for (const key of compKeys) $('fx-' + key).value = Number(comp[key].toFixed(2));
    drawCurves();
  }

  function setScope(next) {
    master = next === 'master';
    renderEffects();
  }
  $('fx-pad').addEventListener('click', () => setScope('pad'));
  $('fx-master').addEventListener('click', () => setScope('master'));
  $('fader-master-effects').addEventListener('click', () => openEffects('master'));

  function show(page) {
    visiblePage = page;
    clearInterval(interval);
    transport.meter(page === 'mixer');
    if (page === 'mixer') {
      renderFaders();
      interval = setInterval(() => {
        const peak = transport.peak();
        $('fader-peak').value = Math.min(peak, 1);
        $('fader-peak-value').textContent = peak > .0001 ? (20 * Math.log10(peak)).toFixed(1) + ' dBFS' : '−∞ dBFS';
      }, 80);
    }
    if (page === 'effects') renderEffects();
  }

  return { show, setScope, renderFaders, renderEffects, setMasterValue: () => {
    if (visiblePage === 'mixer') buildStrip($('fader-master'), 'master');
  } };
}
