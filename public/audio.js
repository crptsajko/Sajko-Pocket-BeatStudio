import { humanizedHit, songAutomation } from './studio-tools.js';
import { layerSample, playsHit, sliceSchedule } from './creative.js?v=studio.1';
import { hitOffsets, stepHitSettings } from './step-groove.js?v=studio.1';
import { prepareEffects } from './fx-worklet.js';
import { rhythmFor, tickTime } from './rhythm.js';
import { createMixGraph, activeEffects, fxReader } from './mix.js?v=studio.1';
import { PAD_COUNT, defaultPadSettings } from './banks.js';
import { eachEvent, noteSettings, songBars, patternLength, songEndTick, songBlocksForLane, automationAt, LANES } from './song.js?v=studio.1';

export const BUILTIN_SOURCE = Object.freeze({
  url: 'https://github.com/crptsajko/Sajko-Pocket-BeatStudio',
  license: 'Built-in synthesized sound',
  creator: 'Sajko Pocket BeatStudio',
});

export const STEPS = 16;
export const PATTERNS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
export const KEYS = '1234qwerasdfzxcv';
export const DEFAULT_TRACKS = [0, 1, 2, 4];
export const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

const TAU = Math.PI * 2;
const RATE = 32000;
const sine = (frequency, t) => Math.sin(TAU * frequency * t);
const decay = (t, speed) => Math.exp(-t * speed);
const drum = (t, low, drop) => Math.sin(TAU * (low * t + drop * (1 - decay(t, 42))));
const metallic = (t, noise) => noise * .5 + [4210, 5523, 6351, 7193].reduce((sum, frequency) => sum + sine(frequency, t) * .11, 0);
const envelope = (t, length) => Math.min(1, t * 650, (length - t) * 140);
const voices = [
  ['Kick', .58, (t, n) => drum(t, 46, 2.9) * decay(t, 9) * .94 + n * decay(t, 280) * .26],
  ['Snare', .31, (t, n, h) => (n * .34 + h * .32 + sine(173, t) * decay(t, 37) * .65) * decay(t, 15)],
  ['Closed Hat', .16, (t, n, h) => metallic(t, h) * decay(t, 32) * .64],
  ['Open Hat', .59, (t, n, h) => metallic(t, h) * decay(t, 8) * .52],
  ['Clap', .29, (t, n, h) => (n * .48 + h * .24) * (decay(t % .015, 122) * decay(t, 70) + decay(Math.abs(t - .047), 27) * .55)],
  ['Rim', .23, (t, n) => (sine(714, t) * .6 + sine(1271, t) * .21) * decay(t, 47) + n * decay(t, 190) * .31],
  ['Shaker', .24, (t, n, h) => h * Math.min(1, t * 30) * decay(t, 16) * .55],
  ['Ride', .76, (t, n, h) => (sine(4381, t) * .12 + sine(6713, t) * .12 + metallic(t, h) * .46) * decay(t, 6)],
  ['Low Tom', .39, (t) => drum(t, 72, .91) * decay(t, 11) * .75],
  ['High Tom', .32, (t) => drum(t, 122, 1.12) * decay(t, 14) * .71],
  ['Cowbell', .31, (t) => (Math.sign(sine(541, t)) * .31 + Math.sign(sine(817, t)) * .19) * decay(t, 19)],
  ['Tambourine', .33, (t, n, h) => metallic(t, h) * decay(t, 15) * (.65 + sine(34, t) * .31)],
  ['Sub Bass', .65, (t) => (sine(55, t) * .72 + sine(110, t) * .15) * Math.min(1, t * 75) * decay(t, 3)],
  ['Chord', .64, (t) => [220, 261.63, 329.63, 392].reduce((sum, frequency) => sum + sine(frequency, t) * .13 + sine(frequency * 2, t) * .038, 0) * Math.min(1, t * 65) * decay(t, 4)],
  ['Pluck', .48, (t) => Math.sin(TAU * 440 * t + sine(660, t) * decay(t, 17) * 2.2) * decay(t, 7) * .47],
  ['FX Sweep', .81, (t, n, h) => (h * .25 + sine(160, t * t) * .2) * Math.sin(Math.PI * t / .81) ** 2],
];

export const names = voices.map(([name]) => name);
export const colors = ['#c9fa67', '#b79aff', '#66dfd0', '#ffad75'];
export const padColor = (pad) => colors[Math.floor(pad % 16 / 4)];
export const emptyPattern = () => Array(PAD_COUNT).fill(0);
export const defaultSettings = defaultPadSettings;
export function starterProject() {
  const a = emptyPattern();
  for (const [pad, hits] of [[0, [0, 6, 8, 11, 14]], [1, [4, 12]], [2, [0, 2, 4, 6, 8, 10, 12, 14]], [4, [4, 12, 15]]]) {
    for (const step of hits) a[pad] |= 1 << step;
  }
  return {
    name: 'Untitled beat', bpm: 92, swing: 0, master: 80, metronome: false, active: 0,
    patterns: [a, emptyPattern(), emptyPattern(), emptyPattern()],
    settings: Array.from({ length: PAD_COUNT }, defaultSettings), samples: {},
  };
}

export function makeKit() {
  let seed = 345924;
  return voices.map(([name, length, voice]) => {
    const data = new Float32Array(Math.round(length * RATE));
    let previous = 0;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      const t = i / RATE;
      data[i] = clamp(voice(t, noise, (noise - previous) / 2) * envelope(t, length), -1, 1);
      previous = noise;
    }
    return { name, rate: RATE, channels: [data], source: { ...BUILTIN_SOURCE } };
  });
}

export const duration = (sample) => sample.channels[0].length / sample.rate;
export const interval = (step, bpm, swing) => 15 / bpm * (1 + (step % 2 ? -1 : 1) * swing / 200);

export function nearestStep(points, time) {
  return points.reduce((closest, point) =>
    !closest || Math.abs(point.time - time) < Math.abs(closest.time - time) ? point : closest, null)?.step ?? 0;
}

const cached = new WeakMap();
function sampleBuffer(context, sample, reversed) {
  let buffers = cached.get(context);
  if (!buffers) cached.set(context, buffers = new WeakMap());
  if (!buffers.has(sample)) buffers.set(sample, []);
  const pair = buffers.get(sample);
  const slot = reversed ? 1 : 0;
  if (!pair[slot]) {
    const buffer = context.createBuffer(sample.channels.length, sample.channels[0].length, sample.rate);
    sample.channels.forEach((data, channel) => {
      if (!reversed) buffer.copyToChannel(data, channel);
      else {
        const destination = buffer.getChannelData(channel);
        for (let i = 0; i < data.length; i++) destination[i] = data[data.length - i - 1];
      }
    });
    pair[slot] = buffer;
  }
  return pair[slot];
}

export function playbackBounds(sample, settings) {
  const length = duration(sample);
  const cycle = length * (settings.end - settings.start);
  const fit = settings.fitBeats && settings.bpm ? cycle * settings.bpm / (settings.fitBeats * 60) : 1;
  const speed = clamp(2 ** (settings.pitch / 12) * fit, .063, 16);
  const offset = length * (settings.reverse ? 1 - settings.end : settings.start);
  const looping = Boolean(settings.sustain || (settings.loop && Number.isFinite(settings.gate) && settings.gate * speed > cycle));
  const seconds = settings.sustain ? Infinity : looping ? settings.gate : Math.min(cycle / speed, settings.gate ?? Infinity);
  return { cycle, offset, speed, looping, seconds };
}

function startVoice(context, destination, sample, settings, at) {
  const voice = context.createBufferSource();
  const gain = context.createGain();
  const { cycle, offset, speed, looping, seconds: fullSeconds } = playbackBounds(sample, settings);
  // Preview can resume within the original bounds without changing the loop boundaries.
  const fraction = Number.isFinite(settings.previewStart) ? clamp(settings.previewStart, settings.start, settings.end) : (settings.reverse ? settings.end : settings.start);
  const initial = settings.reverse ? (settings.end - fraction) / (settings.end - settings.start) : (fraction - settings.start) / (settings.end - settings.start);
  const seconds = Math.min(settings.clipSeconds ?? Infinity, looping ? fullSeconds : Math.min(fullSeconds, cycle * (1 - initial) / speed));
  const startOffset = offset + cycle * initial;
  const end = at + seconds;
  const edge = Math.min(.003, seconds / 2);
  const volume = settings.volume / 100;
  voice.buffer = sampleBuffer(context, sample, settings.reverse);
  voice.playbackRate.value = speed;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + edge);
  if (Number.isFinite(end)) {
    gain.gain.setValueAtTime(volume, end - edge);
    gain.gain.linearRampToValueAtTime(0, end);
  }
  voice.connect(gain);
  let output = gain;
  if (settings.cutoff && settings.cutoff < 20000) {
    const lowpass = context.createBiquadFilter();
    lowpass.frequency.value = settings.cutoff;
    gain.connect(lowpass);
    output = lowpass;
  }
  if (settings.pan) {
    const pan = context.createStereoPanner();
    pan.pan.value = settings.pan / 100;
    output.connect(pan).connect(destination);
  } else output.connect(destination);
  if (looping) {
    voice.loop = true;
    voice.loopStart = offset;
    voice.loopEnd = offset + cycle;
    voice.start(at, startOffset);
    if (Number.isFinite(end)) voice.stop(end);
  } else voice.start(at, startOffset, seconds * speed);
  let stopsAt = end;
  return {
    source: voice,
    progress(now = context.currentTime) {
      if (now < at || now >= stopsAt) return null;
      const elapsed = initial + (now - at) * speed / cycle;
      const position = looping ? elapsed % 1 : Math.min(1, elapsed);
      return settings.reverse ? settings.end - position * (settings.end - settings.start) :
        settings.start + position * (settings.end - settings.start);
    },
    get end() { return stopsAt; },
    cut(when) {
      if (when >= stopsAt) return;
      stopsAt = when;
      voice.stop(when);
    },
    release() {
      const now = context.currentTime;
      const cutoff = Math.min(now + .006, stopsAt);
      if (cutoff <= now || stopsAt <= now + .006) return;
      if (now < at) {
        stopsAt = now;
        voice.stop(now);
        return;
      }
      const currentGain = volume * Math.min(1, (now - at) / edge, (end - now) / edge);
      if (typeof gain.gain.cancelAndHoldAtTime === 'function') gain.gain.cancelAndHoldAtTime(now);
      else {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(currentGain, now);
      }
      gain.gain.linearRampToValueAtTime(0, cutoff);
      stopsAt = cutoff;
      voice.stop(cutoff);
    },
    onEnd: (callback) => voice.addEventListener('ended', callback, { once: true }),
  };
}

export { startVoice as playSampleVoice };

export function playSample(context, destination, sample, settings, at) {
  return startVoice(context, destination, sample, settings, at).source;
}

function playChoppedLoop(context, destination, sample, settings, at) {
  const pieces = sliceSchedule(sample, settings.bpm, settings.sliceIndex);
  const voices = pieces.flatMap((piece) => {
    const available = Math.min(settings.clipSeconds ?? Infinity, settings.gate ?? Infinity) - piece.at;
    if (available <= 0) return [];
    return [startVoice(context, destination, sample, { ...settings, start: piece.start, end: piece.end,
      reverse: false, loop: false, sustain: false, fitBeats: 0, previewStart: undefined,
      clipSeconds: Math.min(available, piece.length), gate: undefined }, at + piece.at)];
  });
  if (!voices.length) return;
  return {
    get end() { return Math.max(...voices.map((voice) => voice.end)); },
    progress: (now) => voices.find((voice) => voice.progress(now) !== null)?.progress(now) ?? null,
    cut: (when) => voices.forEach((voice) => voice.cut(when)),
    release: () => voices.forEach((voice) => voice.release()),
    onEnd: (fn) => { let left = voices.length; voices.forEach((voice) => voice.onEnd(() => { if (--left === 0) fn(); })); },
  };
}

export function createPadPlayer(context, graph, sampleFor = () => undefined) {
  const strikes = new Map();
  const groups = new Map();
  const voices = new Set();
  return {
    play(pad, sample, settings, note, bpm, at, sustain = false) {
      if (!graph.audible(pad)) return;
      const count = strikes.get(pad) ?? 0;
      const chosen = settings.layers?.length ? layerSample(settings, note?.velocity ?? settings.hitVelocity ?? 100, count, sampleFor, sample) : sample;
      if (!chosen) return;
      if (settings.layers?.length) strikes.set(pad, count + 1);
      const voiceSettings = noteSettings({ ...settings, volume: settings.hitVelocity ?? 100, pan: 0, bpm, sustain }, note, bpm);
      voiceSettings.pan = note?.pan ?? settings.hitPan ?? 0;
      voiceSettings.pitch += note?.tune ?? settings.tune ?? 0;
      const destination = graph.pad(pad);
      const voice = chosen.loopSlices && settings.start === 0 && settings.end === 1 && !settings.reverse
        ? playChoppedLoop(context, destination, chosen, voiceSettings, at)
        : startVoice(context, destination, chosen, voiceSettings, at);
      if (!voice) return;
      graph.duck?.(pad, at);
      const group = settings.choke;
      if (group) {
        const previous = groups.get(group);
        previous?.cut(at);
        groups.set(group, voice);
      }
      voices.add(voice);
      voice.onEnd(() => {
        voices.delete(voice);
        if (group && groups.get(group) === voice) groups.delete(group);
      });
      return voice;
    },
    stop() {
      const now = context.currentTime;
      for (const voice of voices) voice.cut(now);
      voices.clear();
      groups.clear();
      strikes.clear();
    },
  };
}

export function click(context, destination, at, downbeat, volume = 80) {
  const source = context.createOscillator();
  const gain = context.createGain();
  source.frequency.value = downbeat ? 1320 : 880;
  gain.gain.setValueAtTime(Math.max(.0001, volume / 500), at);
  gain.gain.exponentialRampToValueAtTime(.0001, at + .043);
  source.connect(gain).connect(destination);
  source.start(at);
  source.stop(at + .045);
  return source;
}

export async function renderAudio(project, samples, { song = false, preMaster = false, rate = 44100, isolatedPad } = {}) {
  const bars = song ? songBars(project) : patternLength(project, project.active);
  const rhythm = rhythmFor(project);
  const barSeconds = tickTime(rhythm.ticks, project.bpm);
  const frames = Math.round((song ? tickTime(songEndTick(project), project.bpm) : barSeconds * bars) * rate);
  const context = new OfflineAudioContext(2, frames * (song ? 1 : 2), rate);
  const scopes = [...(preMaster ? [] : ['master']), ...Array.from({ length: PAD_COUNT }, (_, i) => i)];
  if (scopes.some((scope) => {
    const fx = fxReader(project, scope);
    return fx.crushRate > 0 && activeEffects(fx).includes('bitcrusher');
  }) && !await prepareEffects(context)) throw new Error('Sample rate reduction needs AudioWorklet support to export.');
  const graph = createMixGraph(context, context.destination, project, preMaster, isolatedPad);
  const player = createPadPlayer(context, graph, typeof samples === 'function' ? samples : (pad) => samples[pad]);
  const clips = song && project.songCuts ? LANES.map((_, lane) => songBlocksForLane(project, lane)) : undefined;
  for (let bar = 0; bar < (song ? bars : bars * 2); bar++) {
    const events = [];
    for (const { tick } of rhythm.events) {
      const time = bar * barSeconds + tickTime(tick, project.bpm, project.swing);
      if (isolatedPad === undefined && !preMaster) {
        const automation = automationAt(project, song, bar % bars, tick, clips);
        if (automation || tick === 0 && bar % bars === 0 && project.xyAutomation) graph.performanceFx(automation, time);
      }
      if (song && !preMaster) graph.songAutomation(songAutomation(project, bar * rhythm.ticks + tick), time);
      eachEvent(project, song ? bar : -1, 0, (pad, note, groove, cycle) => {
        const position = song ? bar : bar % bars;
        if (!playsHit(note ?? groove, position, tick, pad, 0, note?.key, cycle ?? 0)) return;
        const hit = humanizedHit(project, pad, note, groove, position, tick, 0);
        for (const offset of hitOffsets(project, tick, hit.groove, hit.note, hit.shift)) events.push({ ...hit, pad, at: time + offset });
      }, tick, bar % bars, clips);
    }
    events.sort((a, b) => a.at - b.at);
    for (const { pad, note, groove, at } of events) {
      const sample = typeof samples === 'function' ? samples(pad) : samples[pad];
      player.play(pad, sample, stepHitSettings(project.settings[pad], groove, project.bpm), note, project.bpm, at);
    }
  }
  const rendered = await context.startRendering();
  const channels = [0, 1].map((channel) => rendered.getChannelData(channel).subarray(song ? 0 : frames));
  return { channels, rate };
}

export async function renderPattern(project, samples, song = false, preMaster = false) {
  const { channels, rate } = await renderAudio(project, samples, { song, preMaster });
  return new Blob([encodeWav(channels, rate)], { type: 'audio/wav' });
}

export function encodeWav(channels, rate, bits = 16) {
  const count = channels.length;
  const frames = channels[0].length;
  const bytes = bits === 32 ? 4 : bits === 24 ? 3 : 2;
  const size = frames * count * bytes;
  const float = bits === 32;
  const header = float ? 58 : 44;
  const padding = size % 2;
  const view = new DataView(new ArrayBuffer(header + size + padding));
  const write = (offset, string) => [...string].forEach((letter, index) => view.setUint8(offset + index, letter.charCodeAt(0)));
  write(0, 'RIFF'); view.setUint32(4, header - 8 + size + padding, true);
  write(8, 'WAVE'); write(12, 'fmt '); view.setUint32(16, float ? 18 : 16, true);
  view.setUint16(20, bits === 32 ? 3 : 1, true); view.setUint16(22, count, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * count * bytes, true);
  view.setUint16(32, count * bytes, true); view.setUint16(34, bytes * 8, true);
  if (float) {
    write(38, 'fact'); view.setUint32(42, 4, true); view.setUint32(46, frames, true);
  }
  write(header - 8, 'data'); view.setUint32(header - 4, size, true);
  for (let frame = 0, offset = header; frame < frames; frame++) {
    for (const channel of channels) {
      const signal = clamp(channel[frame], -1, 1);
      if (bytes === 4) view.setFloat32(offset, channel[frame], true);
      else if (bytes === 3) {
        const value = Math.round(signal * (signal < 0 ? 8388608 : 8388607));
        view.setUint16(offset, value & 65535, true);
        view.setInt8(offset + 2, value >> 16);
      } else view.setInt16(offset, Math.round(signal * (signal < 0 ? 32768 : 32767)), true);
      offset += bytes;
    }
  }
  return view.buffer;
}
