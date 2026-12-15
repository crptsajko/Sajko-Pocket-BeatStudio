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

  numeric($('mix-master'), () => project.master, (value) => {
    project.master = value;
    transport.setMaster();
    onchange('master');
  });

  function renderMix() {
    $('mix-master').value = project.master;
    const fragment = document.createDocumentFragment();
    for (const pad of padSlots(getBank())) {
      const row = document.createElement('tr');
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = padLabel(pad) + ' · ' + getName(pad);
      const settings = project.settings[pad];
      row.append(name);
      for (const [key, label, min, max] of [['volume', 'level', 0, 100], ['pan', 'pan', -100, 100], ['pitch', 'pitch', -24, 24]]) {
        const cell = document.createElement('td');
        const input = document.createElement('input');
        input.type = 'number';
        input.inputMode = 'numeric';
        input.min = min;
        input.max = max;
        input.value = settings[key];
        input.setAttribute('aria-label', padLabel(pad) + ' ' + label);
        numeric(input, () => settings[key], (value) => {
          settings[key] = value;
          if (key !== 'pitch') transport.updateMix(pad);
          onchange(pad);
        });
        cell.append(input);
        row.append(cell);
      }
      for (const [key, title] of [['mute', 'Mute'], ['solo', 'Solo'], ['fx', 'FX']]) {
        const cell = document.createElement('td');
        const control = document.createElement('button');
        control.type = 'button';
        control.className = 'secondary';
        control.textContent = title;
        control.setAttribute('aria-label', padLabel(pad) + ' ' + title);
        if (key === 'fx') control.addEventListener('click', () => openEffects(pad));
        else {
          control.setAttribute('aria-pressed', Boolean(settings[key]));
          control.addEventListener('click', () => {
            settings[key] = !settings[key];
            control.setAttribute('aria-pressed', settings[key]);
            transport.updateMix('routing');
            onchange(pad);
          });
        }
        cell.append(control);
        row.append(cell);
      }
      fragment.append(row);
    }
    $('mix-body').replaceChildren(fragment);
  }

  let visiblePage;
  const channels = $('fader-channels');
  const navigator = $('fader-scroll');
  function syncScroll() {
    if (!channels.clientWidth) return;
    const max = Math.max(0, channels.scrollWidth - channels.clientWidth);
    navigator.max = max;
    navigator.value = Math.round(channels.scrollLeft);
    navigator.disabled = max === 0;
    $('fader-left').disabled = channels.scrollLeft <= 1;
    $('fader-right').disabled = channels.scrollLeft >= max - 1;
    const left = channels.getBoundingClientRect().left;
    const right = left + channels.clientWidth;
    const visible = [...channels.children].filter((strip) => {
      const rect = strip.getBoundingClientRect();
      return rect.right > left + 1 && rect.left < right - 1;
    });
    const first = visible[0]?.dataset.channel;
    const last = visible.at(-1)?.dataset.channel;
    $('fader-position').value = first ? first + (first === last ? '' : '–' + last) : '';
    navigator.setAttribute('aria-valuetext', $('fader-position').value);
  }
  navigator.addEventListener('input', () => { channels.scrollLeft = Number(navigator.value); });
  channels.addEventListener('scroll', syncScroll, { passive: true });
  new ResizeObserver(syncScroll).observe(channels);
  for (const [side, direction] of [['left', -1], ['right', 1]]) {
    $('fader-' + side).addEventListener('click', () => {
      channels.scrollBy({ left: direction * channels.clientWidth * .8, behavior: 'instant' });
    });
  }

  function renderFaders() {
    $('fader-bank').textContent = 'Bank ' + BANKS[getBank()] + ' · 16 pad channels';
    const scroll = channels.scrollLeft;
    const fragments = document.createDocumentFragment();
    for (const pad of padSlots(getBank())) {
      const strip = document.createElement('div');
      strip.className = 'fader-strip';
      strip.dataset.channel = padLabel(pad);
      strip.classList.toggle('selected-strip', pad === getPad());
      buildStrip(strip, pad);
      fragments.append(strip);
    }
    channels.replaceChildren(fragments);
    channels.scrollLeft = scroll;
    buildStrip($('fader-master'), 'master');
    syncScroll();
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
    level.value = format(state[key]);
    slider.setAttribute('aria-valuetext', level.value);
    slider.addEventListener('input', () => {
      state[key] = Number(slider.value);
      level.value = format(state[key]);
      slider.setAttribute('aria-valuetext', level.value);
      if (main) transport.setMaster();
      else transport.updateMix(pad);
      onchange(pad);
    });
    const bottom = document.createElement('div');
    bottom.className = 'fader-actions';
    if (!main) {
      const pan = document.createElement('input');
      const panValue = document.createElement('output');
      pan.type = 'range';
      pan.min = -100;
      pan.max = 100;
      pan.value = state.pan;
      pan.setAttribute('aria-label', name + ' pan');
      function showPan() {
        panValue.value = state.pan === 0 ? 'Center' : (state.pan < 0 ? 'L ' : 'R ') + Math.abs(state.pan);
        pan.setAttribute('aria-valuetext', panValue.value);
      }
      pan.addEventListener('input', () => {
        state.pan = Number(pan.value);
        showPan();
        transport.updateMix(pad);
        onchange(pad);
      });
      showPan();
      const panLabel = document.createElement('label');
      panLabel.className = 'fader-pan';
      panLabel.append('Pan ', panValue, pan);
      const pitch = document.createElement('input');
      pitch.type = 'number';
      pitch.min = -24;
      pitch.max = 24;
      pitch.value = state.pitch;
      pitch.setAttribute('aria-label', name + ' pitch in semitones');
      numeric(pitch, () => state.pitch, (value) => { state.pitch = value; onchange(pad); });
      const pitchLabel = document.createElement('label');
      pitchLabel.append('Pitch', pitch);
      bottom.append(panLabel, pitchLabel);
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
  const sliders = new Map();
  function sliderFor(input, key, getValue, update, pixels, commitOnly = false) {
    const slider = document.createElement('input');
    slider.type = 'range';
    for (const attr of ['min', 'max', 'step']) slider[attr] = input[attr];
    slider.className = 'fx-slider';
    const label = input.labels[0];
    const name = label.firstChild.textContent.trim();
    slider.setAttribute('aria-label', name);
    input.setAttribute('aria-label', name + ' value');
    const control = document.createElement('div');
    control.className = 'fx-control';
    label.replaceWith(control);
    control.append(label, slider);
    sliders.set(key, slider);
    numeric(input, getValue, (value) => {
      slider.value = value;
      update(value);
    }, pixels, commitOnly);
    slider.addEventListener('input', () => {
      input.value = slider.value;
      if (!commitOnly) update(Number(slider.value));
    });
    if (commitOnly) slider.addEventListener('change', () => update(Number(slider.value)));
  }
  for (const key of numericFx) {
    sliderFor($('fx-' + key), key, () => getFx(key), (value) => {
      write({ [key]: value });
      syncEffectStatus(read());
      drawCurves();
    }, ['delayTime', 'reverbPre'].includes(key) ? 2 : 5, key === 'reverbTail');
  }
  for (const key of compKeys) {
    sliderFor($('fx-' + key), key, () => compressorControls(read())[key], (value) => {
      writeCompressor({ [key]: value });
      $('fx-compressor').value = 'custom';
      syncEffectStatus(read());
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

  const inserts = [...document.querySelectorAll('[data-fx]')];
  let activeEffect;
  function openEffect(key) {
    activeEffect = key;
    for (const button of inserts) {
      const expanded = button.dataset.fx === activeEffect;
      button.setAttribute('aria-expanded', expanded);
      $(button.getAttribute('aria-controls')).hidden = !expanded;
    }
    $('fx-placeholder').hidden = Boolean(activeEffect);
    drawCurves();
  }
  for (const button of inserts) {
    button.addEventListener('click', () => openEffect(activeEffect === button.dataset.fx ? undefined : button.dataset.fx));
  }
  function syncEffectStatus(fx) {
    const status = {
      compressor: fx.compressor !== 'off',
      saturation: fx.saturation > 0 && fx.satMix > 0,
      delay: fx.delayMix > 0,
      reverb: fx.reverbMix > 0,
    };
    for (const button of inserts) button.querySelector('small').textContent = status[button.dataset.fx] ? 'On' : 'Off';
  }
  document.addEventListener('sajo:appearance', drawCurves);

  function renderEffects() {
    $('fx-pad').setAttribute('aria-pressed', !master);
    $('fx-master').setAttribute('aria-pressed', master);
    $('fx-target-name').textContent = master ? 'Master output' : padLabel(getPad()) + ' · ' + getName(getPad());
    for (const key of [...numericFx, 'compressor', 'reverb', 'satShape']) $('fx-' + key).value = getFx(key);
    const fx = read();
    const comp = compressorControls(fx);
    for (const key of compKeys) $('fx-' + key).value = Number(comp[key].toFixed(2));
    for (const [key, slider] of sliders) slider.value = $('fx-' + key).value;
    syncEffectStatus(fx);
    drawCurves();
  }

  function setScope(next) {
    master = next === 'master';
    renderEffects();
  }
  $('fx-pad').addEventListener('click', () => setScope('pad'));
  $('fx-master').addEventListener('click', () => setScope('master'));
  for (const id of ['mix-master-effects', 'fader-master-effects']) $(id).addEventListener('click', () => openEffects('master'));

  function show(page) {
    if (page === 'effects' && visiblePage !== page) openEffect();
    visiblePage = page;
    clearInterval(interval);
    const monitored = page === 'mix' || page === 'mixer';
    transport.meter(monitored);
    if (page === 'mix') renderMix();
    if (page === 'mixer') renderFaders();
    if (monitored) {
      interval = setInterval(() => {
        const peak = transport.peak();
        const meter = $(page === 'mixer' ? 'fader-peak' : 'mix-meter');
        meter.value = Math.min(peak, 1);
        if (page === 'mix') $('mix-peak').textContent = peak > .0001 ? (20 * Math.log10(peak)).toFixed(1) + ' dBFS' : '−∞ dBFS';
      }, 80);
    }
    if (page === 'effects') renderEffects();
  }

  return { show, setScope, renderMix, renderFaders, renderEffects, setMasterValue: (value) => {
    $('mix-master').value = value;
    if (visiblePage === 'mixer') buildStrip($('fader-master'), 'master');
  } };
}
