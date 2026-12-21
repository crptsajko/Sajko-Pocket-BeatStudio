import { hitOptions, validHitOptions, secondsForTicks } from './creative.js?v=studio.1';
import { PAD_COUNT } from './banks.js';
import { MAX_NOTE_TICKS, MAX_SEQUENCE_BARS, rhythmFor, tickTime, TICKS_PER_QUARTER } from './rhythm.js';

export const MAX_NUDGE_MS = 30;
export const MAX_RECORD_DELAY = 6;
export const validRecordDelay = (n) => Number.isFinite(n) && n >= 0 && n <= MAX_RECORD_DELAY;
const ON_GRID = Object.freeze([0]);
const key = (pattern, bar, tick, pad) => [pattern, bar, tick, pad].join(':');
const bounded = (number, min, max) => Number.isInteger(number) && number >= min && number <= max;

export function stepGroove(project, pattern, bar, tick, pad) {
  return project.stepGroove?.[key(pattern, bar, tick, pad)];
}

export function setStepGroove(project, pattern, bar, tick, pad, offset, repeats, velocity = 100, delay = 0, gate = 0, loop = false, options) {
  const id = key(pattern, bar, tick, pad);
  const creative = hitOptions(options);
  if (offset || repeats > 1 || velocity !== 100 || delay || gate || Object.keys(creative).length) (project.stepGroove ??= {})[id] = {
    ...creative, offset, repeats, ...(velocity !== 100 && { velocity }), ...(delay && { delay }), ...(gate && { gate }), ...(loop && { loop }),
  };
  else if (project.stepGroove) delete project.stepGroove[id];
}

export function replacePatternGroove(project, target, source) {
  const values = project.stepGroove;
  if (!values) return;
  for (const [id, groove] of Object.entries(values)) {
    if (id.startsWith(target + ':')) delete values[id];
    else if (id.startsWith(source + ':')) values[target + id.slice(1)] = { ...groove };
  }
}

export function validStepGroove(values, extended = false, patterns = 4) {
  return Boolean(values && typeof values === 'object' && !Array.isArray(values) &&
    Object.entries(values).every(([id, value]) => {
      if (!/^[0-7]:(0|[1-9]\d?):(0|[1-9]\d?):(0|[1-9]\d?)$/.test(id)) return false;
      const [pattern, bar, tick, pad] = id.split(':').map(Number);
      return pattern < patterns && bar < (extended ? MAX_SEQUENCE_BARS : 4) && tick < 60 && (tick % 3 === 0 || tick % 4 === 0) && pad < PAD_COUNT &&
        value && validHitOptions(value) && bounded(value.offset, -MAX_NUDGE_MS, MAX_NUDGE_MS) && bounded(value.repeats, 1, 4) &&
        (value.velocity === undefined || bounded(value.velocity, 1, 100)) &&
        (value.delay === undefined || validRecordDelay(value.delay)) &&
        (value.gate === undefined || (extended && bounded(value.gate, 1, MAX_NOTE_TICKS))) &&
        (value.loop === undefined || (extended && typeof value.loop === 'boolean'));
    }));
}

// Times are relative to the swung grid event. Keep the first hit inside the bar,
// and distribute retriggers through the resulting step, without crossing its end.
export function hitOffsets(project, tick, groove, note, shift = 0) {
  const delay = note?.delay ?? groove?.delay ?? 0;
  if (!shift && !groove && !delay && !(note?.repeats > 1)) return ON_GRID;
  const rhythm = rhythmFor(project);
  const at = tickTime(tick, project.bpm, project.swing);
  // Off-grid hits keep playing after a grid change. Use their original subdivision.
  const nextTick = Math.min(rhythm.ticks, tick + (tick % rhythm.division === 0 ? rhythm.division : tick % 3 === 0 ? 3 : 4));
  const span = tickTime(nextTick, project.bpm, project.swing) - at;
  const barEnd = tickTime(rhythm.ticks, project.bpm);
  const raw = delay * 60 / (project.bpm * TICKS_PER_QUARTER);
  const start = delay ? Math.max(-at, Math.min(barEnd - at - .0001, raw + shift)) :
    Math.max(-at, Math.min(span / 2, (groove?.offset ?? 0) / 1000 + shift));
  const repeats = note?.repeats ?? groove?.repeats ?? 1;
  const end = Math.min(barEnd - at, Math.max(start + 0.0001, span));
  return Array.from({ length: repeats }, (_, i) => start + (end - start) * i / repeats);
}

// Apply only to this scheduled hit; the pad mix remains unchanged.
export function stepHitSettings(settings, groove, bpm = 120) {
  return !groove ? settings : {
    ...settings, ...hitOptions(groove), ...(groove.pan !== undefined && { hitPan: groove.pan }), ...(groove.clipGate && { clipSeconds: secondsForTicks(groove.clipGate, bpm) }), ...(groove.velocity !== undefined && { hitVelocity: groove.velocity }),
    ...(groove.gate && { gate: groove.gate * 60 / (bpm * TICKS_PER_QUARTER) }),
    ...(groove.loop && { loop: true }),
  };
}

export function recordedPosition(points, now, bpm, quantize = true) {
  const nearest = points.reduce((best, item) =>
    !best || Math.abs(item.time - now) < Math.abs(best.time - now) ? item : best, null);
  if (quantize || !nearest) return nearest;
  const previous = points.reduce((best, item) =>
    item.time <= now && (!best || item.time > best.time) ? item : best, null);
  // A recording started during count-in may only have a future anchor.
  const anchor = previous ?? nearest;
  const delay = Math.min(MAX_RECORD_DELAY, Math.max(0, (now - anchor.time) * bpm * TICKS_PER_QUARTER / 60));
  return { ...anchor, delay };
}
