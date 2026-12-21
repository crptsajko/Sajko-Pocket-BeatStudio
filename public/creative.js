import { PAD_COUNT } from './banks.js';
import { rhythmFor, noteTicks, TICKS_PER_QUARTER } from './rhythm.js';

export const PATTERN_COUNT = 8;
export const HIT_FIELDS = { chance: [0, 100, 100], tune: [-24, 24, 0], pan: [-100, 100, 0],
  cutoff: [80, 20000, 20000], sliceIndex: [0, 32, 0], every: [1, 16, 1], cycle: [1, 16, 1] };

export function hitOptions(source) {
  const result = {};
  for (const [key, [min, max, fallback]] of Object.entries(HIT_FIELDS)) {
    const value = source?.[key];
    if (Number.isInteger(value) && value >= min && value <= max && value !== fallback) result[key] = value;
  }
  return result;
}

export function validHitOptions(source) {
  return Object.entries(HIT_FIELDS).every(([key, [min, max]]) =>
    source[key] === undefined || Number.isInteger(source[key]) && source[key] >= min && source[key] <= max);
}

// Give playback, stems and MIDI the same decisions for a given pass.
export function playsHit(options, bar, tick, pad, pass = 0, key = 60, cyclePass = pass) {
  const every = options?.every ?? 1;
  if (every > 1 && cyclePass % every !== Math.min(every, options?.cycle ?? 1) - 1) return false;
  const chance = options?.chance ?? 100;
  if (chance <= 0) return false;
  if (chance >= 100) return true;
  let n = Math.imul((bar + 1) * 4096 + tick * 64 + pad, 0x45d9f3b) ^
    Math.imul(pass + 1, 0x119de1f3) ^ Math.imul(key + 1, 0x27d4eb2d);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296 < chance / 100;
}

export function distributedHits(length, count, rotate = 0) {
  count = Math.max(0, Math.min(length, Math.trunc(count)));
  return Array.from({ length }, (_, i) => ((i + length - rotate % length) % length * count) % length < count);
}

export function beatEnd(rhythm, beats) {
  const size = rhythm.pulses.length;
  const bars = Math.floor(beats / size);
  return bars * rhythm.ticks + rhythm.pulses.slice(0, beats % size).reduce((a, b) => a + b, 0);
}

export function usedBeats(rhythm, endTick) {
  if (endTick <= 0) return 0;
  const bars = Math.ceil(endTick / rhythm.ticks) - 1;
  let end = bars * rhythm.ticks;
  let beats = bars * rhythm.pulses.length;
  for (const pulse of rhythm.pulses) {
    end += pulse; beats++;
    if (end >= endTick) break;
  }
  return beats;
}

export function trimEvent(note, groove, ticks) {
  if (ticks <= 0) return null;
  if (note && !note.oneShot && noteTicks(note) <= ticks) return { note, groove: { ...groove, clipGate: ticks } };
  if (note) return { note: note.oneShot ? note : { ...note, ticks }, groove: { ...groove, clipGate: ticks } };
  return { note, groove: { ...groove, clipGate: ticks, ...(groove?.gate && { gate: Math.min(groove.gate, ticks) }) } };
}

export function loopSliceDetails(value) {
  if (!value || !Number.isFinite(value.bpm) || value.bpm < 20 || value.bpm > 480 ||
      !Array.isArray(value.bounds) || value.bounds.length < 3 || value.bounds.length > 33 ||
      value.bounds.some((n, i) => !Number.isFinite(n) || n < 0 || n > 1 || i && n <= value.bounds[i - 1])) return;
  return { bpm: value.bpm, bounds: [...value.bounds] };
}

export function sliceSchedule(sample, bpm, index = 0) {
  const { bounds, bpm: sourceBpm } = sample.loopSlices;
  const duration = sample.channels[0].length / sample.rate;
  return bounds.slice(0, -1).flatMap((start, i) => {
    if (index && i !== index - 1) return [];
    const end = bounds[i + 1];
    const ratio = index ? 1 : sourceBpm / bpm;
    return [{ start, end, at: index ? 0 : (start - bounds[0]) * duration * ratio,
      length: (end - start) * duration * ratio }];
  });
}

export function layerSample(settings, velocity, count, sampleFor, fallback) {
  const alternatives = (settings.layers ?? []).map(sampleFor).filter(Boolean);
  const samples = [fallback, ...alternatives].filter(Boolean);
  if (!samples.length) return;
  return settings.layerMode === 'velocity' ?
    samples[Math.min(samples.length - 1, Math.floor(velocity / 101 * samples.length))] : samples[count % samples.length];
}

export function variantRow(project, pattern, pad, read, write, groove, set, random = Math.random) {
  const rhythm = rhythmFor(project);
  let count = 0;
  for (let bar = 0; bar < project.patternLengths[pattern]; bar++) {
    for (const { tick } of rhythm.steps) {
      if (!read(project, pattern, pad, tick, bar)) continue;
      const was = groove(project, pattern, bar, tick, pad);
      const shake = 4 + Math.floor(random() * 9);
      const velocity = Math.max(1, Math.min(100, (was?.velocity ?? 100) + (count % 2 ? shake : -shake)));
      set(project, pattern, bar, tick, pad, was?.offset ?? 0, was?.repeats ?? 1,
        velocity, was?.delay, was?.gate, was?.loop, was);
      count++;
    }
  }
  if (count && rhythm.steps.length > 1) {
    const bar = project.patternLengths[pattern] - 1;
    const tick = rhythm.steps.at(-1).tick;
    if (!read(project, pattern, pad, tick, bar)) {
      write(project, pattern, pad, tick, true, bar);
      set(project, pattern, bar, tick, pad, 0, 1, 62);
    }
  }
  return count;
}

export const secondsForTicks = (ticks, bpm) => ticks * 60 / (bpm * TICKS_PER_QUARTER);
export const validLayerPads = (pads) => Array.isArray(pads) && pads.length <= 3 &&
  new Set(pads).size === pads.length && pads.every((pad) => Number.isInteger(pad) && pad >= 0 && pad < PAD_COUNT);
