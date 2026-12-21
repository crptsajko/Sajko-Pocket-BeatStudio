export const TICKS_PER_QUARTER = 12;
export const MAX_SEQUENCE_BARS = 64;
export const MAX_NOTE_TICKS = MAX_SEQUENCE_BARS * 60;
export const STRAIGHT = 3;
export const TRIPLET = 4;
export const MAX_STRAIGHT_STEPS = 20;
export const MAX_TRIPLET_STEPS = 15;

const METERS = {
  '2/4': [12, 12],
  '3/4': [12, 12, 12],
  '4/4': [12, 12, 12, 12],
  '5/4': [12, 12, 12, 12, 12],
  '6/8': [18, 18],
  '7/8': [12, 12, 18],
};
const layouts = new Map();

export function rhythmFor(project) {
  const meter = Object.prototype.hasOwnProperty.call(METERS, project.meter) ? project.meter : '4/4';
  const division = project.grid === 'triplet' ? TRIPLET : STRAIGHT;
  const key = meter + ':' + division;
  if (layouts.has(key)) return layouts.get(key);
  const pulses = METERS[meter];
  const beats = new Map();
  let ticks = 0;
  pulses.forEach((length, index) => { beats.set(ticks, index); ticks += length; });
  const steps = [];
  const events = [];
  let group = 0;
  for (let tick = 0; tick < ticks; tick++) {
    const beat = beats.get(tick);
    if (beat !== undefined) group = beat;
    const cell = tick % division === 0 ? steps.length : -1;
    if (cell >= 0) steps.push({ tick, group, beat: beat !== undefined });
    if (tick % STRAIGHT === 0 || tick % TRIPLET === 0 || beat !== undefined) {
      events.push({ tick, cell, beat: beat ?? -1 });
    }
  }
  const layout = { meter, division, ticks, steps, events, pulses };
  layouts.set(key, layout);
  return layout;
}

// Swing lengthens the first sixteenth of each pair; quarter and eighth boundaries stay fixed.
export function tickTime(tick, bpm, swing = 0) {
  const offset = (tick % 6 + 6) % 6;
  const warped = tick + Math.min(offset, 6 - offset) * swing / 200;
  return warped * 60 / (bpm * TICKS_PER_QUARTER);
}

export function storageSlot(tick) {
  return tick % STRAIGHT === 0
    ? { triplet: false, index: tick / STRAIGHT }
    : { triplet: true, index: tick / TRIPLET };
}

export const noteTicks = (note) => note.ticks ?? note.length * STRAIGHT;
