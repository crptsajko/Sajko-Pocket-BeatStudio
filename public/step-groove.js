import { PAD_COUNT } from './banks.js';
import { rhythmFor, tickTime } from './rhythm.js';

export const MAX_NUDGE_MS = 30;
const ON_GRID = Object.freeze([0]);
const key = (pattern, bar, tick, pad) => [pattern, bar, tick, pad].join(':');
const bounded = (number, min, max) => Number.isInteger(number) && number >= min && number <= max;

export function stepGroove(project, pattern, bar, tick, pad) {
  return project.stepGroove?.[key(pattern, bar, tick, pad)];
}

export function setStepGroove(project, pattern, bar, tick, pad, offset, repeats) {
  const id = key(pattern, bar, tick, pad);
  if (offset || repeats > 1) (project.stepGroove ??= {})[id] = { offset, repeats };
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

export function validStepGroove(values) {
  return Boolean(values && typeof values === 'object' && !Array.isArray(values) &&
    Object.entries(values).every(([id, value]) => {
      if (!/^[0-3]:[0-3]:(0|[1-9]\d?):(0|[1-9]\d?)$/.test(id)) return false;
      const [, , tick, pad] = id.split(':').map(Number);
      return tick < 60 && (tick % 3 === 0 || tick % 4 === 0) && pad < PAD_COUNT &&
        value && bounded(value.offset, -MAX_NUDGE_MS, MAX_NUDGE_MS) && bounded(value.repeats, 1, 4);
    }));
}

// Times are relative to the swung grid event. Keep the first hit inside the bar,
// and distribute retriggers through the resulting step, without crossing its end.
export function hitOffsets(project, tick, groove) {
  if (!groove) return ON_GRID;
  const rhythm = rhythmFor(project);
  const at = tickTime(tick, project.bpm, project.swing);
  // Off-grid hits keep playing after a grid change. Use their original subdivision.
  const nextTick = Math.min(rhythm.ticks, tick + (tick % rhythm.division === 0 ? rhythm.division : tick % 3 === 0 ? 3 : 4));
  const span = tickTime(nextTick, project.bpm, project.swing) - at;
  const start = Math.max(-at, Math.min(span / 2, groove.offset / 1000));
  return Array.from({ length: groove.repeats }, (_, i) => start + (span - start) * i / groove.repeats);
}
