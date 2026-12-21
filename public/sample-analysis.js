import { clamp, duration } from './audio.js?v=0.11.0';

const HOP = .01;
export const MIN_SLICE_SECONDS = .008;
export const MAX_CUTS = 14;
export const MAX_GRID_CUTS = 31;

function spacedCuts(start, end, spacing) {
  if (!Number.isFinite(spacing) || spacing < MIN_SLICE_SECONDS) return [];
  const cuts = [];
  for (let index = 1; index <= MAX_GRID_CUTS; index++) {
    const at = start + index * spacing;
    if (end - at < MIN_SLICE_SECONDS) break;
    cuts.push(at);
  }
  return cuts;
}

export function gridCuts(start, end, bpm, division) {
  if (![4, 8, 16, 32].includes(division) || !(bpm > 0)) return [];
  return spacedCuts(start, end, 240 / bpm / division);
}

export function barCuts(start, end, bpm, beatsPerBar, loopBars) {
  return spacedCuts(start, end, 60 / bpm * beatsPerBar * loopBars);
}

export function equalCuts(start, end, slices) {
  if (!Number.isInteger(slices) || slices < 2 || slices > MAX_GRID_CUTS + 1) return [];
  return spacedCuts(start, end, (end - start) / slices);
}

export function analyzeSample(sample) {
  const channels = sample.channels;
  const hop = Math.round(sample.rate * HOP);
  const seconds = hop / sample.rate;
  const count = Math.floor(channels[0].length / hop);
  const onset = new Float32Array(count);
  let previous = 0;
  let highest = 0;

  for (let i = 0; i < count; i++) {
    let energy = 0;
    const offset = i * hop;
    for (const channel of channels) {
      for (let frame = offset; frame < offset + hop; frame++) energy += channel[frame] ** 2;
    }
    const level = Math.log1p(40 * Math.sqrt(energy / (hop * channels.length)));
    const strength = Math.max(0, level - previous);
    onset[i] = strength;
    highest = Math.max(highest, strength);
    previous = level;
  }

  const hits = [];
  const gap = Math.ceil(.065 / seconds);
  if (highest > .025) {
    for (let i = 0; i < count; i++) {
      const strength = onset[i];
      if (strength < Math.max(.075, highest * .10) || strength <= (onset[i - 1] ?? 0) || strength < (onset[i + 1] ?? 0)) continue;
      const last = hits[hits.length - 1];
      if (last && i - last.frame < gap) {
        if (strength > last.strength) hits.pop();
        else continue;
      }
      hits.push({ frame: i, time: i * seconds, strength });
    }
  }

  const bpm = estimateBpm(hits, seconds);
  return { hits, bpm };
}

function estimateBpm(hits, hop) {
  if (hits.length < 4 || hits[hits.length - 1].time - hits[0].time < 1.05) return null;

  const intervals = [];
  for (let i = 1; i < hits.length; i++) {
    const interval = hits[i].time - hits[i - 1].time;
    if (interval >= .16 && interval <= 1.25) intervals.push(interval);
  }
  if (intervals.length < 3) return null;

  let best;
  for (let bpm = 60; bpm <= 190; bpm++) {
    const beat = 60 / bpm;
    let score = 0;
    let direct = 0;
    for (const interval of intervals) {
      const coefficient = interval / beat;
      const ratio = [.5, 1, 2].reduce((nearest, value) =>
        Math.abs(value - coefficient) < Math.abs(nearest - coefficient) ? value : nearest, 1);
      const distance = Math.abs(interval - ratio * beat);
      const tolerance = Math.max(2.25 * hop, beat * .055);
      const weight = Math.max(0, 1 - distance / tolerance);
      score += weight * (ratio === 1 ? 1 : .55);
      if (ratio === 1) direct += weight;
    }
    if (!best || score > best.score) best = { bpm, score, direct };
  }
  return best.score / intervals.length >= .53 && best.direct >= 1.65 ? best.bpm : null;
}

export function automaticCuts(hits, start, end, maxCuts = 7) {
  const cuts = [];
  const firstInRange = hits.find((hit) => hit.time >= start);
  const precedingAttack = hits.some((hit) => hit.time < start && start - hit.time < .12);
  for (const { time, strength } of [...hits].sort((a, b) => b.strength - a.strength)) {
    // Keep the first attack in the first slice unless a previous hit is still ringing.
    if (!precedingAttack && firstInRange?.time === time) continue;
    if (time - start < .075 || end - time < .075 || cuts.some((other) => Math.abs(time - other) < .075)) continue;
    // A short lead-in keeps the attack at the beginning of the new piece.
    cuts.push(time - .004);
    if (cuts.length === maxCuts) break;
  }
  return cuts.sort((a, b) => a - b);
}

export function sliceRegions(sample, trim, cuts) {
  const length = duration(sample);
  const start = clamp(trim.start, 0, 1) * length;
  const end = clamp(trim.end, 0, 1) * length;
  const boundaries = [start];
  for (const cut of [...cuts].sort((a, b) => a - b)) {
    if (cut - boundaries[boundaries.length - 1] >= MIN_SLICE_SECONDS && end - cut >= MIN_SLICE_SECONDS) boundaries.push(cut);
    if (boundaries.length > MAX_GRID_CUTS) break;
  }
  boundaries.push(end);
  return boundaries.slice(1).map((endTime, i) => ({
    start: boundaries[i] / length,
    end: endTime / length,
  }));
}

export function extractSlice(sample, region, index) {
  const size = sample.channels[0].length;
  const first = Math.round(region.start * size);
  const last = Math.round(region.end * size);
  const name = sample.name.slice(0, 54) + ' / ' + String(index + 1).padStart(2, '0');
  const { slice, cutSource, loopSlices, ...audio } = sample;
  return { ...audio, name, channels: sample.channels.map((channel) => channel.slice(first, last)) };
}
