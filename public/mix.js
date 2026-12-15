export const COMPRESSORS = {
  glue: { name: 'Bus glue', threshold: -18, ratio: 2, attack: .020, release: .180, knee: 16, gain: 1.12 },
  punch: { name: 'Drum punch', threshold: -23, ratio: 4, attack: .025, release: .100, knee: 8, gain: 1.38 },
  smooth: { name: 'Smooth level', threshold: -25, ratio: 3, attack: .008, release: .280, knee: 20, gain: 1.28 },
  tight: { name: 'Peak tame', threshold: -13, ratio: 12, attack: .002, release: .080, knee: 3, gain: 1 },
};
export const ROOMS = {
  room: { name: 'Room', length: .43, decay: 4.1 },
  plate: { name: 'Plate', length: .92, decay: 3.1 },
  hall: { name: 'Hall', length: 1.6, decay: 2.5 },
};
export const SATURATION_SHAPES = Object.freeze(['soft', 'hard', 'tape', 'fold']);
export const DEFAULT_FX = Object.freeze({
  compressor: 'off', saturation: 0, satBias: 0, satMix: 100, satShape: 'soft', delayMix: 0, delayTime: 250,
  delayFeedback: 35, delayTone: 4200, reverb: 'room', reverbMix: 0, reverbPre: 0,
  eqLow: 0, eqMid: 0, eqHigh: 0,
  filterMix: 0, filterFrequency: 1200, filterQ: 1, filterType: 'lowpass',
  crushMix: 0, crushBits: 12, chorusMix: 0, chorusRate: .8, chorusDepth: 4,
  phaserMix: 0, phaserRate: .5, phaserDepth: 50, tremoloDepth: 0, tremoloRate: 4,
  limiterOn: 0, limiterThreshold: -1, limiterRelease: 100,
});
export const fxReader = (project, pad) => (pad === 'master' ? project.mix?.master : project.mix?.pads?.[pad]) ?? DEFAULT_FX;

export function editFx(project, pad, field, value) {
  project.mix ??= { master: {}, pads: {} };
  const fx = pad === 'master' ? project.mix.master : (project.mix.pads[pad] ??= {});
  fx[field] = value;
}

export function channelAudible(settings, pad, solo = settings.some((item) => item.solo)) {
  return !settings[pad]?.mute && (!solo || Boolean(settings[pad]?.solo));
}

const bounded = (value, min, max, fallback) =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? value : fallback));

export function compressorControls(fx) {
  const preset = Object.hasOwn(COMPRESSORS, fx.compressor) ? COMPRESSORS[fx.compressor] : COMPRESSORS.glue;
  const values = fx.compressor === 'custom' ? fx.comp ?? {} : {};
  return {
    threshold: bounded(values.threshold, -60, 0, preset.threshold),
    ratio: bounded(values.ratio, 1, 20, preset.ratio),
    knee: bounded(values.knee, 0, 40, preset.knee),
    attack: bounded(values.attack, 0, 250, preset.attack * 1000),
    release: bounded(values.release, 1, 1000, preset.release * 1000),
    makeup: bounded(values.makeup, -12, 18, 20 * Math.log10(preset.gain)),
  };
}

export function compressorCurve(input, { threshold, ratio, knee, makeup }) {
  const delta = input - threshold;
  const slope = 1 / ratio - 1;
  if (knee && Math.abs(delta) < knee / 2) return input + slope * (delta + knee / 2) ** 2 / (2 * knee) + makeup;
  return input + Math.max(0, delta) * slope + makeup;
}

export function saturationCurve(x, fx) {
  const shape = fx.satShape;
  const drive = 1 + bounded(fx.saturation, 0, 100, 0) * .055;
  const bias = bounded(fx.satBias, -50, 50, 0) / 100;
  const mix = bounded(fx.satMix, 0, 100, 100) / 100;
  if (shape === 'fold') {
    const fold = (value) => {
      const phase = value - 4 * Math.floor((value + 1) / 4);
      return phase <= 1 ? phase : 2 - phase;
    };
    const zero = fold(bias * drive);
    const wet = (fold((x + bias) * drive) - zero) / (1 + Math.abs(zero));
    return x * (1 - mix) + wet * mix;
  }
  const shapeValue = (value) => shape === 'hard' ? bounded(value, -1, 1, 0)
    : shape === 'tape' ? value / (1 + Math.abs(value)) : Math.tanh(value);
  const zero = shapeValue(bias * drive);
  const output = (shapeValue((x + bias) * drive) - zero) / Math.max(.001,
    Math.abs(shapeValue((1 + bias) * drive) - zero), Math.abs(shapeValue((-1 + bias) * drive) - zero));
  return x * (1 - mix) + output * mix;
}

export function reverbLength(fx) {
  const room = Object.hasOwn(ROOMS, fx.reverb) ? ROOMS[fx.reverb] : ROOMS.room;
  return bounded(fx.reverbTail, 100, 3000, room.length * 1000);
}

export function activeEffects(fx) {
  return [
    ...((fx.eqLow || fx.eqMid || fx.eqHigh) ? ['eq'] : []),
    ...(fx.filterMix > 0 ? ['filter'] : []),
    ...(fx.crushMix > 0 ? ['bitcrusher'] : []),
    ...((fx.compressor === 'custom' || Object.hasOwn(COMPRESSORS, fx.compressor)) ? ['compressor'] : []),
    ...(fx.saturation > 0 && fx.satMix !== 0 ? ['saturation'] : []),
    ...(fx.chorusMix > 0 ? ['chorus'] : []),
    ...(fx.phaserMix > 0 ? ['phaser'] : []),
    ...(fx.tremoloDepth > 0 ? ['tremolo'] : []),
    ...(fx.delayMix > 0 ? ['delay'] : []),
    ...(fx.reverbMix > 0 ? ['reverb'] : []),
    ...(fx.limiterOn === 1 ? ['limiter'] : []),
  ];
}

const impulses = new WeakMap();
function impulse(context, roomName, duration) {
  let rooms = impulses.get(context);
  if (!rooms) impulses.set(context, rooms = new Map());
  const key = roomName + ':' + duration;
  if (rooms.has(key)) return rooms.get(key);
  const room = ROOMS[roomName];
  const length = Math.round(context.sampleRate * duration / 1000);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  let seed = 9301;
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let color = 0;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      color = .65 * color + .35 * (seed / 2147483648 - 1);
      data[i] = color * Math.min(1, i / 80) * (1 - i / length) ** room.decay;
    }
  }
  if (rooms.size >= 6) rooms.delete(rooms.keys().next().value);
  rooms.set(key, buffer);
  return buffer;
}

function smooth(context, param, value) {
  if (context.currentTime === 0) param.value = value;
  else param.setTargetAtTime(value, context.currentTime, .015);
}

function makeStage(context, key) {
  if (key === 'compressor') {
    const input = context.createDynamicsCompressor();
    const output = context.createGain();
    input.connect(output);
    return { input, output, nodes: [input, output], update(fx) {
      const comp = compressorControls(fx);
      for (const name of ['threshold', 'ratio', 'knee']) smooth(context, input[name], comp[name]);
      for (const name of ['attack', 'release']) smooth(context, input[name], comp[name] / 1000);
      smooth(context, output.gain, 10 ** (comp.makeup / 20));
    } };
  }
  if (key === 'saturation') {
    const input = context.createWaveShaper();
    let last;
    return { input, output: input, nodes: [input], update(fx) {
      const next = [fx.saturation, fx.satShape, fx.satBias, fx.satMix].join(':');
      if (last === next) return;
      last = next;
      // Include an exact center sample to preserve silence even at the fold's corners.
      const curve = new Float32Array(fx.satShape === 'fold' ? 513 : 512);
      for (let i = 0; i < curve.length; i++) curve[i] = saturationCurve(i * 2 / (curve.length - 1) - 1, fx);
      input.curve = curve;
    } };
  }
  if (key === 'eq') {
    const low = context.createBiquadFilter(), mid = context.createBiquadFilter(), high = context.createBiquadFilter();
    low.type = 'lowshelf'; low.frequency.value = 180;
    mid.type = 'peaking'; mid.frequency.value = 1000; mid.Q.value = 1;
    high.type = 'highshelf'; high.frequency.value = 5000;
    low.connect(mid).connect(high);
    return { input: low, output: high, nodes: [low, mid, high], update(fx) {
      for (const [node, field] of [[low, 'eqLow'], [mid, 'eqMid'], [high, 'eqHigh']])
        smooth(context, node.gain, bounded(fx[field], -12, 12, 0));
    } };
  }
  if (key === 'limiter') {
    const node = context.createDynamicsCompressor();
    node.knee.value = 0;
    node.ratio.value = 20;
    node.attack.value = 0;
    return { input: node, output: node, nodes: [node], update(fx) {
      smooth(context, node.threshold, bounded(fx.limiterThreshold, -24, 0, -1));
      smooth(context, node.release, bounded(fx.limiterRelease, 20, 500, 100) / 1000);
    } };
  }
  if (key === 'tremolo') {
    const input = context.createGain();
    const lfo = context.createOscillator();
    const amount = context.createGain();
    lfo.connect(amount).connect(input.gain);
    lfo.start();
    return { input, output: input, nodes: [input, lfo, amount], dispose: () => lfo.stop(), update(fx) {
      const depth = bounded(fx.tremoloDepth, 0, 100, 0) / 100;
      smooth(context, input.gain, 1 - depth / 2);
      smooth(context, amount.gain, depth / 2);
      smooth(context, lfo.frequency, bounded(fx.tremoloRate, .1, 12, 4));
    } };
  }
  const input = context.createGain();
  const output = context.createGain();
  const dry = context.createGain();
  const wet = context.createGain();
  input.connect(dry).connect(output);
  if (key === 'filter') {
    const filter = context.createBiquadFilter();
    input.connect(filter).connect(wet).connect(output);
    return { input, output, nodes: [input, output, dry, wet, filter], update(fx) {
      const mix = bounded(fx.filterMix, 0, 100, 0) / 100;
      const type = ['lowpass', 'highpass', 'bandpass'].includes(fx.filterType) ? fx.filterType : 'lowpass';
      if (filter.type !== type) filter.type = type;
      smooth(context, filter.frequency, bounded(fx.filterFrequency, 80, 16000, 1200));
      smooth(context, filter.Q, bounded(fx.filterQ, .1, 12, 1));
      smooth(context, dry.gain, 1 - mix);
      smooth(context, wet.gain, mix);
    } };
  }
  if (key === 'bitcrusher') {
    const crusher = context.createWaveShaper();
    input.connect(crusher).connect(wet).connect(output);
    let lastBits;
    return { input, output, nodes: [input, output, dry, wet, crusher], update(fx) {
      const bits = Math.round(bounded(fx.crushBits, 4, 16, 12));
      if (bits !== lastBits) {
        const steps = 2 ** (bits - 1);
        crusher.curve = Float32Array.from({ length: 65537 }, (_, i) => Math.round((i / 32768 - 1) * steps) / steps);
        lastBits = bits;
      }
      const mix = bounded(fx.crushMix, 0, 100, 0) / 100;
      smooth(context, dry.gain, 1 - mix); smooth(context, wet.gain, mix);
    } };
  }
  if (key === 'chorus' || key === 'phaser') {
    const lfo = context.createOscillator();
    const modulation = context.createGain();
    const stages = key === 'chorus' ? [context.createDelay(.05)] :
      Array.from({ length: 4 }, () => context.createBiquadFilter());
    if (key === 'phaser') stages.forEach((filter) => { filter.type = 'allpass'; filter.frequency.value = 900; filter.Q.value = .7; });
    else stages[0].delayTime.value = .018;
    let head = input;
    for (const node of stages) { head.connect(node); head = node; }
    head.connect(wet).connect(output);
    lfo.connect(modulation);
    for (const node of stages) modulation.connect(key === 'chorus' ? node.delayTime : node.frequency);
    lfo.start();
    return { input, output, nodes: [input, output, dry, wet, lfo, modulation, ...stages], dispose: () => lfo.stop(), update(fx) {
      const mix = bounded(key === 'chorus' ? fx.chorusMix : fx.phaserMix, 0, 100, 0) / 100;
      smooth(context, dry.gain, 1 - mix);
      smooth(context, wet.gain, mix);
      smooth(context, lfo.frequency, bounded(key === 'chorus' ? fx.chorusRate : fx.phaserRate, .1, 5, .5));
      smooth(context, modulation.gain, key === 'chorus' ? bounded(fx.chorusDepth, 0, 10, 4) / 1000 :
        bounded(fx.phaserDepth, 0, 100, 50) * 8);
    } };
  }
  if (key === 'delay') {
    const delay = context.createDelay(1.5);
    const feedback = context.createGain();
    const color = context.createBiquadFilter();
    color.type = 'lowpass';
    color.frequency.value = 4200;
    input.connect(delay).connect(wet).connect(output);
    delay.connect(color).connect(feedback).connect(delay);
    return { input, output, nodes: [input, output, dry, wet, delay, feedback, color], update(fx) {
      const mix = bounded(fx.delayMix, 0, 100, 0) / 100;
      smooth(context, dry.gain, 1 - mix);
      smooth(context, wet.gain, mix);
      smooth(context, delay.delayTime, bounded(fx.delayTime, 40, 900, 250) / 1000);
      smooth(context, color.frequency, bounded(fx.delayTone, 500, 16000, 4200));
      smooth(context, feedback.gain, bounded(fx.delayFeedback, 0, 72, 35) / 100);
    } };
  }
  const reverb = context.createConvolver();
  const pre = context.createDelay(.2);
  input.connect(pre).connect(reverb).connect(wet).connect(output);
  let impulseKey;
  return { input, output, nodes: [input, output, dry, wet, pre, reverb], update(fx) {
    const mix = bounded(fx.reverbMix, 0, 100, 0) / 100;
    const next = Object.hasOwn(ROOMS, fx.reverb) ? fx.reverb : 'room';
    const duration = reverbLength(fx);
    if (impulseKey !== next + ':' + duration) {
      impulseKey = next + ':' + duration;
      reverb.buffer = impulse(context, next, duration);
    }
    smooth(context, pre.delayTime, bounded(fx.reverbPre, 0, 150, 0) / 1000);
    smooth(context, dry.gain, 1 - mix);
    smooth(context, wet.gain, mix);
  } };
}

function makeRack(context) {
  const input = context.createGain();
  const output = context.createGain();
  const stages = new Map();
  let signature;
  function update(values) {
    const fx = { ...DEFAULT_FX, ...values };
    const keys = activeEffects(fx);
    const next = keys.join(',');
    if (signature !== next) {
      input.disconnect();
      for (const [key, stage] of stages) {
        if (stage.output.numberOfOutputs > 0) stage.output.disconnect();
        if (!keys.includes(key)) {
          stage.dispose?.();
          stage.nodes.filter((node) => node !== stage.output).forEach((node) => node.disconnect());
          stages.delete(key);
        }
      }
      let head = input;
      for (const key of keys) {
        if (!stages.has(key)) stages.set(key, makeStage(context, key));
        const stage = stages.get(key);
        head.connect(stage.input);
        head = stage.output;
      }
      head.connect(output);
      signature = next;
    }
    for (const stage of stages.values()) stage.update(fx);
  }
  return { input, output, update };
}

export function createMixGraph(context, destination, project, preMaster = false, isolatedPad) {
  const rack = makeRack(context);
  const master = context.createGain();
  rack.output.connect(master).connect(destination);
  const channels = new Map();
  let masterMeter;
  let metersEnabled = false;
  let meterPads;
  let solo = project.settings.some((item) => item.solo);

  function createMeter(source) {
    const splitter = context.createChannelSplitter(2);
    const left = context.createAnalyser(), right = context.createAnalyser();
    left.fftSize = right.fftSize = 512;
    source.connect(splitter);
    splitter.connect(left, 0);
    splitter.connect(right, 1);
    return { source, splitter, left, right, buffer: new Float32Array(512) };
  }
  function removeMeter(meter) {
    meter.source.disconnect(meter.splitter);
    meter.splitter.disconnect();
  }
  function measure(meter) {
    if (!meter) return [0, 0];
    return [meter.left, meter.right].map((analyser) => {
      analyser.getFloatTimeDomainData(meter.buffer);
      let peak = 0;
      for (const value of meter.buffer) peak = Math.max(peak, Math.abs(value));
      return peak;
    });
  }
  function syncChannelMeter(pad, channel) {
    const needed = metersEnabled && (!meterPads || meterPads.has(pad));
    if (needed && !channel.meter) channel.meter = createMeter(channel.cut);
    else if (!needed && channel.meter) { removeMeter(channel.meter); channel.meter = undefined; }
  }

  function updateMaster() {
    rack.update(preMaster ? DEFAULT_FX : fxReader(project, 'master'));
    smooth(context, master.gain, preMaster ? 1 : project.master / 100);
  }

  function updateChannel(pad, channel, updateFx) {
    const { volume, pan } = project.settings[pad];
    smooth(context, channel.trim.gain, volume / 100);
    smooth(context, channel.pan.pan, pan / 100);
    smooth(context, channel.cut.gain, channelAudible(project.settings, pad, solo) ? 1 : 0);
    if (updateFx) channel.rack.update(fxReader(project, pad));
  }

  updateMaster();
  return {
    monitor: master,
    pad(pad) {
      if (!channels.has(pad)) {
        const trim = context.createGain();
        const pan = context.createStereoPanner();
        const cut = context.createGain();
        const effects = makeRack(context);
        trim.connect(pan).connect(effects.input);
        effects.output.connect(cut);
        if (isolatedPad === undefined || pad === isolatedPad) cut.connect(rack.input);
        const channel = { trim, pan, rack: effects, cut };
        channels.set(pad, channel);
        updateChannel(pad, channel, true);
        syncChannelMeter(pad, channel);
      }
      return channels.get(pad).trim;
    },
    update(scope) {
      if (scope === 'master') updateMaster();
      else if (scope === 'routing') {
        solo = project.settings.some((item) => item.solo);
        for (const [pad, channel] of channels) updateChannel(pad, channel, false);
      } else if (channels.has(scope)) updateChannel(scope, channels.get(scope), true);
    },
    audible: (pad) => channelAudible(project.settings, pad, solo),
    meter(enabled, pads) {
      metersEnabled = enabled;
      meterPads = pads ? new Set(pads) : undefined;
      if (enabled && !masterMeter) masterMeter = createMeter(master);
      else if (!enabled && masterMeter) { removeMeter(masterMeter); masterMeter = undefined; }
      for (const [pad, channel] of channels) syncChannelMeter(pad, channel);
    },
    peak() { return Math.max(...measure(masterMeter)); },
    levels() {
      const pads = {};
      for (const [pad, channel] of channels) if (channel.meter) pads[pad] = measure(channel.meter);
      return { master: measure(masterMeter), pads };
    },
  };
}
