import { BANKS, defaultPadSettings, padLabel, padSlots } from './banks.js';
import { bindScrub, scrubValue } from './scrub.js';
import { COMPRESSORS, ROOMS, DEFAULT_FX, fxReader, editFx, compressorControls, reverbLength, activeEffects } from './mix.js?v=mixer.2';

import { connectCurves } from './fx-curves.js';
import { FX_PRESETS, EXTRA_FX, presetFor } from './fx-presets.js?v=mixer.2';
import { makeExtraEffects, drawExtraEffects } from './extra-fx-ui.js?v=mixer.2';

const numericFx = ['saturation', 'satBias', 'satMix', 'delayMix', 'delayTime', 'delayFeedback', 'delayTone', 'reverbMix', 'reverbTail', 'reverbPre'];
const compKeys = ['threshold', 'ratio', 'knee', 'attack', 'release', 'makeup'];
export function connectMixer({ project, getBank, getPad, getName, selectPad, openEffects, onchange, transport, preferences }) {
  const $ = (id) => document.getElementById(id);
  let master = false;
  let mixerMaster = false;
  let lastMixerPad;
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
    if (lastMixerPad !== getPad()) { mixerMaster = false; lastMixerPad = getPad(); }
    if (visiblePage === 'mixer' && preferences.mixerMeters) transport.meter(true, padSlots(getBank()));
    $('fader-bank').textContent = 'Bank ' + BANKS[getBank()] + ' · 16 pad channels';
    const scroll = channels.scrollLeft;
    const fragments = document.createDocumentFragment();
    for (const pad of padSlots(getBank())) {
      const strip = document.createElement('div');
      strip.className = 'fader-strip';
      strip.dataset.channel = padLabel(pad);
      strip.dataset.pad = pad;
      strip.classList.toggle('selected-strip', !mixerMaster && pad === getPad());
      buildStrip(strip, pad);
      fragments.append(strip);
    }
    channels.replaceChildren(fragments);
    channels.scrollLeft = scroll;
    buildStrip($('fader-master'), 'master');
    renderInserts();
    syncScroll();
  }

  function renderInserts() {
    const scope = mixerMaster ? 'master' : getPad();
    $('mixer-insert-target').textContent = mixerMaster ? 'Master output' : padLabel(scope) + ' · ' + getName(scope);
    const active = activeEffects({ ...DEFAULT_FX, ...fxReader(project, scope) });
    const buttons = [...document.querySelectorAll('.fx-list [data-fx]')].map((item) => {
      const button = document.createElement('button');
      const key = item.dataset.fx;
      button.type = 'button';
      button.className = 'secondary mixer-insert';
      button.textContent = item.childNodes[1].textContent.trim();
      button.dataset.active = String(active.includes(key));
      button.setAttribute('aria-label', button.textContent + ' · ' + (active.includes(key) ? 'On' : 'Off'));
      button.addEventListener('click', () => openEffects(scope, key));
      return button;
    });
    $('mixer-insert-list').replaceChildren(...buttons);
  }

  function buildStrip(container, pad) {
    const main = pad === 'master';
    const name = main ? 'Master' : padLabel(pad);
    const state = main ? project : project.settings[pad];
    const key = main ? 'master' : 'volume';
    const title = document.createElement('button');
    title.textContent = name;
    title.type = 'button';
    title.className = 'secondary';
    title.setAttribute('aria-pressed', main ? mixerMaster : !mixerMaster && pad === getPad());
    title.addEventListener('click', () => {
      mixerMaster = main;
      if (!main) selectPad(pad);
      renderFaders();
      if (visiblePage === 'mixer') (main ? $('fader-master') : $('fader-channels').querySelector('.selected-strip'))?.querySelector('button')?.focus({ preventScroll: true });
    });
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
    slider.dataset.reset = main ? 80 : defaultPadSettings().volume;
    slider.setAttribute('aria-label', name + ' fader');
    slider.setAttribute('aria-orientation', 'vertical');
    slider.value = state[key];
    track.append(slider);
    const meters = document.createElement('div');
    meters.className = 'fader-meters';
    for (const side of ['left', 'right']) {
      const meter = document.createElement('meter');
      meter.max = 1;
      meter.value = 0;
      meter.dataset.side = side;
      meter.setAttribute('aria-label', name + ' ' + side + ' peak');
      meters.append(meter);
    }
    track.append(meters);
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
      const pan = document.createElement('input');
      const panValue = document.createElement('output');
      pan.type = 'range';
      pan.dataset.reset = defaultPadSettings().pan;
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
      bottom.append(panLabel);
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
    const activeCount = activeEffects({ ...DEFAULT_FX, ...fxReader(project, pad) }).length;
    effects.textContent = activeCount ? 'FX · ' + activeCount : 'FX';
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

  makeExtraEffects();
  const extraFields = Object.values(EXTRA_FX).flatMap(({ fields }) => fields.map(([field]) => field));
  const allNumericFx = [...numericFx, ...extraFields];
  const presetControls = new Map();
  for (const key of Object.keys(FX_PRESETS)) {
    if (key === 'compressor') continue; // The compressor already exposes its preset selector.
    const wrapper = document.createElement('label');
    wrapper.className = 'fx-preset';
    wrapper.append('Preset ');
    const select = document.createElement('select');
    select.id = 'preset-' + key;
    select.setAttribute('aria-label', EXTRA_FX[key]?.title ? EXTRA_FX[key].title + ' preset' : key + ' preset');
    select.replaceChildren(...FX_PRESETS[key].map(([id, name]) => new Option(name, id)), new Option('Custom', 'custom'));
    wrapper.append(select);
    document.querySelector('#plugin-' + key + ' h3').after(wrapper);
    presetControls.set(key, select);
    select.addEventListener('change', () => {
      const preset = FX_PRESETS[key].find(([id]) => id === select.value);
      if (!preset) return;
      write(preset[2]);
      renderEffects();
    });
  }
  for (const { select } of Object.values(EXTRA_FX)) {
    if (!select) continue;
    const [field] = select;
    $('fx-' + field).addEventListener('change', (event) => {
      const value = field === 'limiterOn' ? Number(event.target.value) : event.target.value;
      write({ [field]: value });
      renderEffects();
    });
  }

  $('fx-compressor').replaceChildren(new Option('Off', 'off'), ...Object.entries(COMPRESSORS)
    .map(([key, value]) => new Option(value.name, key)), new Option('Custom', 'custom'));
  $('fx-reverb').replaceChildren(...Object.entries(ROOMS).map(([key, value]) => new Option(value.name, key)));
  const drawBaseCurves = connectCurves({ read, write, writeCompressor, sync: () => renderEffects() });
  const drawCurves = () => { drawBaseCurves(); drawExtraEffects(read()); };
  const getFx = (key) => key === 'reverbTail' ? reverbLength(read()) : read()[key];
  const sliders = new Map();
  function sliderFor(input, key, getValue, update, pixels, commitOnly = false) {
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.dataset.reset = key === 'reverbTail' ? reverbLength(DEFAULT_FX) :
      compKeys.includes(key) ? Number(compressorControls(DEFAULT_FX)[key].toFixed(2)) : DEFAULT_FX[key];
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
  function syncPresets() {
    const values = read();
    for (const [key, select] of presetControls) select.value = presetFor(key, values, getFx);
  }
  for (const key of allNumericFx) {
    sliderFor($('fx-' + key), key, () => getFx(key), (value) => {
      write({ [key]: value });
      syncEffectStatus(read());
      syncPresets();
      drawCurves();
    }, ['delayTime', 'reverbPre'].includes(key) ? 2 : 5, key === 'reverbTail');
  }
  for (const key of compKeys) {
    sliderFor($('fx-' + key), key, () => compressorControls(read())[key], (value) => {
      writeCompressor({ [key]: value });
      $('fx-compressor').value = 'custom';
      syncEffectStatus(read());
      syncPresets();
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
    if (activeEffect && matchMedia('(max-width: 700px)').matches) {
      $('plugin-' + activeEffect).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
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
      eq: Boolean(fx.eqLow || fx.eqMid || fx.eqHigh),
      filter: fx.filterMix > 0,
      bitcrusher: fx.crushMix > 0,
      chorus: fx.chorusMix > 0,
      phaser: fx.phaserMix > 0,
      tremolo: fx.tremoloDepth > 0,
      limiter: fx.limiterOn === 1,
    };
    for (const button of inserts) button.querySelector('small').textContent = status[button.dataset.fx] ? 'On' : 'Off';
  }
  document.addEventListener('sajo:appearance', drawCurves);

  function renderEffects() {
    $('fx-pad').setAttribute('aria-pressed', !master);
    $('fx-master').setAttribute('aria-pressed', master);
    $('fx-target-name').textContent = master ? 'Master output' : padLabel(getPad()) + ' · ' + getName(getPad());
    for (const key of [...allNumericFx, 'compressor', 'reverb', 'satShape', 'filterType', 'limiterOn']) $('fx-' + key).value = getFx(key);
    const fx = read();
    const comp = compressorControls(fx);
    for (const key of compKeys) $('fx-' + key).value = Number(comp[key].toFixed(2));
    for (const [key, slider] of sliders) slider.value = $('fx-' + key).value;
    syncEffectStatus(fx);
    syncPresets();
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
    if (page === 'effects' && visiblePage !== page) openEffect();
    visiblePage = page;
    clearInterval(interval);
    const meters = page === 'mixer' && preferences.mixerMeters;
    transport.meter(meters, meters ? padSlots(getBank()) : undefined);
    if (page === 'mixer') {
      renderFaders();
      if (!meters) return;
      interval = setInterval(() => {
        const levels = transport.levels();
        const show = (strip, peaks) => {
          for (const [index, side] of ['left', 'right'].entries()) {
            const meter = strip.querySelector('meter[data-side="' + side + '"]');
            if (meter) meter.value = Math.min(peaks[index] || 0, 1);
          }
        };
        show($('fader-master'), levels.master);
        for (const strip of channels.children) show(strip, levels.pads[strip.dataset.pad] || [0, 0]);
        const peak = Math.max(...levels.master);
        $('fader-peak-value').textContent = peak > .0001 ? (20 * Math.log10(peak)).toFixed(1) + ' dBFS' : '−∞ dBFS';
      }, 80);
    }
    if (page === 'effects') renderEffects();
  }
  document.addEventListener('sajo:preferences', (event) => {
    if (event.detail === 'mixerMeters' && visiblePage === 'mixer') show('mixer');
  });

  return { show, setScope, openEffect, renderFaders, renderEffects, setMasterValue: () => {
    if (visiblePage === 'mixer') buildStrip($('fader-master'), 'master');
  } };
}
