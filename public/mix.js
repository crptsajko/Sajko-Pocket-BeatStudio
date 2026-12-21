import { rateCrusherReady } from './fx-worklet.js';
import { bandActive, eqBands, setBandNode } from './eq.js';
import { ADVANCED_FX, FILTER_TYPES, delayMilliseconds } from './fx-options.js';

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
  ...ADVANCED_FX,
});
export const fxReader = (project, pad) => (pad === 'master' ? project.mix?.master : project.mix?.pads?.[pad]) ?? DEFAULT_FX;

export function editFx(project, pad, field, value) {
  project.mix ??= { master: {}, pads: {} };
  const fx = pad === 'master' ? project.mix.master : (project.mix.pads[pad] ??= {});
  if (value === undefined) delete fx[field];
  else fx[field] = value;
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
    ...(eqBands(fx).some(bandActive) ? ['eq'] : []),
    ...(fx.filterMix > 0 ? ['filter'] : []),
    ...(fx.crushMix > 0 ? ['bitcrusher'] : []),
    ...((fx.compressor === 'custom' || Object.hasOwn(COMPRESSORS, fx.compressor)) ? ['compressor'] : []),
    ...(fx.saturation > 0 && fx.satMix !== 0 ? ['saturation'] : []),
    ...(fx.chorusMix > 0 ? ['chorus'] : []),
    ...(fx.phaserMix > 0 ? ['phaser'] : []),
    ...(fx.tremoloDepth > 0 && fx.tremoloMix !== 0 ? ['tremolo'] : []),
    ...(fx.delayMix > 0 ? ['delay'] : []),
    ...(fx.reverbMix > 0 ? ['reverb'] : []),
    ...(fx.limiterOn === 1 ? ['limiter'] : []),
  ].filter((key) => !fx.bypassed?.[key]);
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

function setCut(context, node, type, frequency, enabled) {
  node.type = enabled ? type : 'peaking';
  node.gain.value = 0;
  if (enabled) {
    smooth(context, node.frequency, Math.min(frequency, context.sampleRate * .49));
    node.Q.value = -3;
  }
}

function makeStage(context, key) {
  if (key === 'compressor') {
    const input = context.createGain();
    const output = context.createGain();
    const compressor = context.createDynamicsCompressor();
    const mix = context.createGain(), dry = context.createGain(), makeup = context.createGain();
    // A unity compressor supplies the same internal lookahead on the parallel dry path.
    const align = context.createDynamicsCompressor();
    align.ratio.value = 1;
    input.connect(align).connect(dry).connect(output);
    input.connect(compressor).connect(makeup).connect(mix).connect(output);
    return { input, output, nodes: [input, output, compressor, mix, dry, makeup, align], reduction: () => compressor.reduction, update(fx) {
      const comp = compressorControls(fx);
      for (const name of ['threshold', 'ratio', 'knee']) smooth(context, compressor[name], comp[name]);
      for (const name of ['attack', 'release']) smooth(context, compressor[name], comp[name] / 1000);
      smooth(context, makeup.gain, 10 ** (comp.makeup / 20));
      smooth(context, mix.gain, fx.compMix / 100);
      smooth(context, dry.gain, 1 - fx.compMix / 100);
    } };
  }
  if (key === 'saturation') {
    const input = context.createWaveShaper();
    const output = context.createGain();
    input.connect(output);
    let last;
    return { input, output, nodes: [input, output], update(fx) {
      input.oversample = fx.satOversample;
      smooth(context, output.gain, 10 ** (fx.satOutput / 20));
      const next = [fx.saturation, fx.satShape, fx.satBias, fx.satMix].join(':');
      if (last === next) return;
      last = next;
      const curve = new Float32Array(fx.satShape === 'fold' ? 513 : 512);
      for (let i = 0; i < curve.length; i++) curve[i] = saturationCurve(i * 2 / (curve.length - 1) - 1, fx);
      input.curve = curve;
    } };
  }
  if (key === 'eq') {
    const input = context.createGain(), output = context.createGain();
    const filters = [];
    let signature;
    return { input, output, nodes: [input, output], dispose: () => filters.forEach((node) => node.disconnect()), update(fx) {
      const bands = eqBands(fx);
      const stages = bands.flatMap((band, i) => !bandActive(band) ? [] :
        band.slope === 24 && ['lowpass', 'highpass'].includes(band.type) ? [[i, 0], [i, 1]] : [[i, 0]]);
      const next = stages.map(([i]) => i + ':' + bands[i].type).join(',');
      if (next !== signature) {
        input.disconnect();
        filters.forEach((node) => node.disconnect());
        filters.length = 0;
        let head = input;
        for (const [i, stage] of stages) {
          const node = context.createBiquadFilter();
          setBandNode(node, bands[i], context.sampleRate, undefined, stage);
          head.connect(node);
          head = node;
          filters.push(node);
        }
        head.connect(output);
        signature = next;
      } else stages.forEach(([i, stage], index) => {
        setBandNode(filters[index], bands[i], context.sampleRate, (param, value) => smooth(context, param, value), stage);
      });
    } };
  }
  if (key === 'limiter') {
    const input = context.createGain(), output = context.createGain();
    const node = context.createDynamicsCompressor();
    const clip = context.createWaveShaper(), direct = context.createGain(), limited = context.createGain();
    node.knee.value = 0;
    node.ratio.value = 20;
    node.attack.value = 0;
    input.connect(node);
    node.connect(direct).connect(output);
    node.connect(clip).connect(limited).connect(output);
    let last;
    return { input, output, nodes: [input, output, node, clip, direct, limited], reduction: () => node.reduction, update(fx) {
      const clipOn = fx.limiterMode === 'ceiling';
      if (clipOn && last !== fx.limiterCeiling) {
        last = fx.limiterCeiling;
        const ceiling = 10 ** (last / 20);
        clip.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.max(-ceiling, Math.min(ceiling, i / 1024 - 1)));
      }
      smooth(context, input.gain, 10 ** (fx.limiterInput / 20));
      direct.gain.value = clipOn ? 0 : 1;
      limited.gain.value = clipOn ? 1 : 0;
      smooth(context, node.threshold, fx.limiterThreshold);
      smooth(context, node.release, fx.limiterRelease / 1000);
    } };
  }
  if (key === 'tremolo') {
    const input = context.createGain();
    const lfo = context.createOscillator();
    const amount = context.createGain();
    lfo.connect(amount).connect(input.gain);
    lfo.start();
    return { input, output: input, nodes: [input, lfo, amount], dispose: () => lfo.stop(), update(fx) {
      const depth = bounded(fx.tremoloDepth, 0, 100, 0) * fx.tremoloMix / 10000;
      lfo.type = fx.tremoloWave;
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
    const second = context.createBiquadFilter();
    const one = context.createGain(), two = context.createGain();
    input.connect(filter).connect(one).connect(wet).connect(output);
    filter.connect(second).connect(two).connect(wet);
    return { input, output, nodes: [input, output, dry, wet, filter, second, one, two], update(fx) {
      const mix = bounded(fx.filterMix, 0, 100, 0) / 100;
      const type = FILTER_TYPES.includes(fx.filterType) ? fx.filterType : 'lowpass';
      for (const node of [filter, second]) {
        node.type = type;
        smooth(context, node.frequency, bounded(fx.filterFrequency, 80, Math.min(16000, context.sampleRate * .49), 1200));
        smooth(context, node.Q, bounded(fx.filterQ, .1, 12, 1));
      }
      const steep = fx.filterSlope === 24;
      smooth(context, one.gain, steep ? 0 : 1);
      smooth(context, two.gain, steep ? 1 : 0);
      smooth(context, dry.gain, 1 - mix);
      smooth(context, wet.gain, mix);
    } };
  }
  if (key === 'bitcrusher') {
    const crusher = context.createWaveShaper();
    const drive = context.createGain();
    input.connect(drive).connect(crusher);
    wet.connect(output);
    let lastBits, hold;
    return { input, output, nodes: [input, output, dry, wet, crusher, drive], dispose() { hold?.disconnect(); }, update(fx) {
      const needsHold = fx.crushRate > 0 && rateCrusherReady(context);
      if (needsHold && !hold) {
        hold = new AudioWorkletNode(context, 'sajo-rate-crusher', { outputChannelCount: [2] });
        crusher.disconnect();
        crusher.connect(hold).connect(wet);
      } else if (!needsHold && (hold || lastBits === undefined)) {
        crusher.disconnect();
        hold?.disconnect();
        hold = undefined;
        crusher.connect(wet);
      }
      if (hold) smooth(context, hold.parameters.get('rate'), fx.crushRate);
      const bits = Math.round(bounded(fx.crushBits, 4, 16, 12));
      if (bits !== lastBits) {
        const steps = 2 ** (bits - 1);
        crusher.curve = Float32Array.from({ length: 65537 }, (_, i) => Math.round((i / 32768 - 1) * steps) / steps);
        lastBits = bits;
      }
      smooth(context, drive.gain, 10 ** (fx.crushDrive / 20));
      const mix = bounded(fx.crushMix, 0, 100, 0) / 100;
      smooth(context, dry.gain, 1 - mix); smooth(context, wet.gain, mix * 10 ** (fx.crushOutput / 20));
    } };
  }
  if (key === 'chorus') {
    input.channelCount = 2;
    input.channelCountMode = 'explicit';
    const splitter = context.createChannelSplitter(2), merger = context.createChannelMerger(2);
    const lfo = context.createOscillator();
    const delays = [context.createDelay(.05), context.createDelay(.05)];
    const mod = [context.createGain(), context.createGain()];
    input.connect(splitter);
    merger.connect(wet).connect(output);
    delays.forEach((node, i) => {
      splitter.connect(node, i);
      node.connect(merger, 0, i);
      lfo.connect(mod[i]).connect(node.delayTime);
    });
    lfo.start();
    return { input, output, nodes: [input, output, dry, wet, splitter, merger, lfo, ...delays, ...mod], dispose: () => lfo.stop(), update(fx) {
      smooth(context, dry.gain, 1 - fx.chorusMix / 100);
      smooth(context, wet.gain, fx.chorusMix / 100);
      smooth(context, lfo.frequency, fx.chorusRate);
      for (const node of delays) smooth(context, node.delayTime, fx.chorusDelay / 1000);
      smooth(context, mod[0].gain, fx.chorusDepth / 1000);
      smooth(context, mod[1].gain, fx.chorusDepth / 1000 * (1 - 2 * fx.chorusStereo / 100));
    } };
  }
  if (key === 'phaser') {
    const lfo = context.createOscillator(), modulation = context.createGain();
    const stages = Array.from({ length: 4 }, () => context.createBiquadFilter());
    let head = input;
    lfo.connect(modulation);
    for (const node of stages) {
      node.type = 'allpass';
      head.connect(node);
      head = node;
      modulation.connect(node.frequency);
    }
    head.connect(wet).connect(output);
    lfo.start();
    return { input, output, nodes: [input, output, dry, wet, lfo, modulation, ...stages], dispose: () => lfo.stop(), update(fx) {
      smooth(context, dry.gain, 1 - fx.phaserMix / 100);
      smooth(context, wet.gain, fx.phaserMix / 100);
      smooth(context, lfo.frequency, fx.phaserRate);
      smooth(context, modulation.gain, Math.min(fx.phaserDepth * 8, fx.phaserCenter - 20));
      for (const node of stages) {
        smooth(context, node.frequency, fx.phaserCenter);
        smooth(context, node.Q, fx.phaserQ);
      }
    } };
  }
  if (key === 'delay') {
    input.channelCount = 2;
    input.channelCountMode = 'explicit';
    const split = context.createChannelSplitter(2), merge = context.createChannelMerger(2);
    const pair = Array.from({ length: 2 }, () => ({
      delay: context.createDelay(1.6), same: context.createGain(), cross: context.createGain(),
      color: context.createBiquadFilter(), low: context.createBiquadFilter(),
    }));
    input.connect(split);
    merge.connect(wet).connect(output);
    pair.forEach(({ delay, same, cross, color, low }, index) => {
      color.type = 'lowpass';
      split.connect(delay, index);
      delay.connect(merge, 0, index);
      delay.connect(color).connect(low);
      low.connect(same).connect(delay);
      low.connect(cross).connect(pair[1 - index].delay);
    });
    return { input, output, nodes: [input, output, dry, wet, split, merge, ...pair.flatMap(Object.values)], update(fx, bpm) {
      smooth(context, dry.gain, 1 - fx.delayMix / 100);
      smooth(context, wet.gain, fx.delayMix / 100);
      const crossAmount = fx.delayCross / 100;
      for (const { delay, same, cross, color, low } of pair) {
        smooth(context, delay.delayTime, delayMilliseconds(fx, bpm) / 1000);
        smooth(context, color.frequency, fx.delayTone);
        setCut(context, low, 'highpass', fx.delayLowCut, fx.delayLowCut > 0);
        smooth(context, same.gain, fx.delayFeedback / 100 * (1 - crossAmount));
        smooth(context, cross.gain, fx.delayFeedback / 100 * crossAmount);
      }
    } };
  }
  const reverb = context.createConvolver();
  const pre = context.createDelay(.2);
  const low = context.createBiquadFilter(), high = context.createBiquadFilter();
  input.connect(pre).connect(reverb).connect(low).connect(high).connect(wet).connect(output);
  let impulseKey;
  return { input, output, nodes: [input, output, dry, wet, pre, reverb, low, high], update(fx) {
    const mix = bounded(fx.reverbMix, 0, 100, 0) / 100;
    const next = Object.hasOwn(ROOMS, fx.reverb) ? fx.reverb : 'room';
    const duration = reverbLength(fx);
    if (impulseKey !== next + ':' + duration) {
      impulseKey = next + ':' + duration;
      reverb.buffer = impulse(context, next, duration);
    }
    setCut(context, low, 'highpass', fx.reverbLowCut, fx.reverbLowCut > 0);
    setCut(context, high, 'lowpass', fx.reverbHighCut, fx.reverbHighCut < 20000);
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
  let fx;
  function update(values, bpm) {
    fx = { ...DEFAULT_FX, ...values };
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
    for (const stage of stages.values()) stage.update(fx, bpm);
  }
  return { input, output, update, tempo: (bpm) => stages.get('delay')?.update(fx, bpm), reduction: (key) => stages.get(key)?.reduction?.() ?? 0 };
}

export function createMixGraph(context, destination, project, preMaster = false, isolatedPad) {
  const rack = makeRack(context);
  const master = context.createGain();
  const songGain = context.createGain();
  rack.output.connect(master).connect(songGain).connect(destination);
  let xy, songFx;
  let performer;
  function performanceFx(point, at = context.currentTime) {
    xy = point;
    applyPerformance(at);
  }
  function applyPerformance(at) {
    if (!xy && songFx?.filter === undefined && songFx?.reverb === undefined && !performer) return;
    if (!performer) {
      const filter = context.createBiquadFilter();
      const wet = context.createGain();
      const room = context.createConvolver();
      room.buffer = impulse(context, 'room', 700);
      songGain.disconnect(destination);
      songGain.connect(filter).connect(destination);
      filter.connect(room).connect(wet).connect(destination);
      performer = { filter, wet };
    }
    const x = songFx?.filter ?? xy?.[0] ?? 100;
    const y = songFx?.reverb ?? xy?.[1] ?? 0;
    performer.filter.frequency.setTargetAtTime(Math.min(context.sampleRate * .49, 80 * 250 ** (x / 100)), at, .012);
    performer.wet.gain.setTargetAtTime(y / 200, at, .012);
  }
  const channels = new Map();
  let masterMeter;
  let spectrum;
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
    rack.update(preMaster ? DEFAULT_FX : fxReader(project, 'master'), project.bpm);
    smooth(context, master.gain, preMaster ? 1 : project.master / 100);
  }

  function updateChannel(pad, channel, updateFx) {
    const { volume, pan } = project.settings[pad];
    smooth(context, channel.trim.gain, volume / 100);
    smooth(context, channel.pan.pan, pan / 100);
    smooth(context, channel.cut.gain, channelAudible(project.settings, pad, solo) ? 1 : 0);
    if (updateFx) channel.rack.update(fxReader(project, pad), project.bpm);
  }

  updateMaster();
  return {
    output: master, performanceFx,
    songAutomation(point, at) {
      if (!point && !songFx) return;
      songFx = point;
      songGain.gain.setTargetAtTime((point?.volume ?? 100) / 100, at, .012);
      applyPerformance(at);
    },
    resetPerformance() {
      const now = context.currentTime;
      songGain.gain.cancelScheduledValues(now);
      songGain.gain.setTargetAtTime(1, now, .012);
      for (const channel of channels.values()) {
        channel.duck.gain.cancelScheduledValues(now);
        channel.duck.gain.setTargetAtTime(1, now, .012);
      }
      songFx = undefined;
      if (!performer) return;
      for (const param of [performer.filter.frequency, performer.wet.gain]) param.cancelScheduledValues(now);
      performanceFx(null);
    },
    duck(source, at) {
      const duck = project.tools?.duck;
      if (!duck?.amount || source !== duck.source || source === duck.target) return;
      this.pad(duck.target);
      const param = channels.get(duck.target).duck.gain;
      param.cancelScheduledValues(at);
      param.setTargetAtTime(1 - duck.amount / 100, at, .003);
      param.setTargetAtTime(1, at + .018, duck.release / 3000);
    },
    monitor: master,
    pad(pad) {
      if (!channels.has(pad)) {
        const trim = context.createGain();
        const pan = context.createStereoPanner();
        const cut = context.createGain();
        const effects = makeRack(context);
        trim.connect(pan).connect(effects.input);
        const duck = context.createGain();
        effects.output.connect(duck).connect(cut);
        if (isolatedPad === undefined || pad === isolatedPad) cut.connect(rack.input);
        const channel = { trim, pan, rack: effects, cut, duck };
        channels.set(pad, channel);
        updateChannel(pad, channel, true);
        syncChannelMeter(pad, channel);
      }
      return channels.get(pad).trim;
    },
    update(scope) {
      if (scope === 'tempo') {
        rack.tempo(project.bpm);
        for (const channel of channels.values()) channel.rack.tempo(project.bpm);
      } else if (scope === 'master') updateMaster();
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
    reduction(scope, key) { return (scope === 'master' ? rack : channels.get(scope)?.rack)?.reduction(key) ?? 0; },
    spectrum(scope) {
      const source = scope === 'master' ? rack.input : channels.get(scope)?.rack.input;
      if (spectrum?.source !== source) {
        if (spectrum) spectrum.source.disconnect(spectrum.analyser);
        spectrum = undefined;
        if (source) {
          const analyser = context.createAnalyser();
          analyser.fftSize = 4096;
          source.connect(analyser);
          spectrum = { source, analyser, values: new Float32Array(analyser.frequencyBinCount), sampleRate: context.sampleRate };
        }
      }
      if (spectrum) spectrum.analyser.getFloatFrequencyData(spectrum.values);
      return spectrum;
    },
    peak() { return Math.max(...measure(masterMeter)); },
    levels() {
      const pads = {};
      for (const [pad, channel] of channels) if (channel.meter) pads[pad] = measure(channel.meter);
      return { master: measure(masterMeter), pads };
    },
  };
}
