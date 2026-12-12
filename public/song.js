import { MAX_STRAIGHT_STEPS, MAX_TRIPLET_STEPS, STRAIGHT, rhythmFor, noteTicks, storageSlot, TICKS_PER_QUARTER } from './rhythm.js';
import { BANKS, PAD_COUNT, defaultPadSettings } from './banks.js';

const groups = ['Drums · 01–04', 'Percussion · 05–08', 'Tones · 09–12', 'Bass & loops · 13–16'];
export const LANES = BANKS.flatMap((bank) => groups.map((group) => bank + ' · ' + group));
export const BARS = 8;
export const blankNotes = (length = MAX_STRAIGHT_STEPS) => Array.from({ length }, () => []);
export const emptySong = () => Array.from({ length: LANES.length }, () => Array(BARS).fill(-1));

export function upgradeProject(project) {
  project.notes ??= project.patterns.map(() => blankNotes());
  for (const row of project.notes) while (row.length < MAX_STRAIGHT_STEPS) row.push([]);
  project.tripletNotes ??= project.patterns.map(() => blankNotes(MAX_TRIPLET_STEPS));
  project.tripletPatterns ??= project.patterns.map(() => Array(PAD_COUNT).fill(0));
  project.song ??= emptySong();
  while (project.song.length < LANES.length) project.song.push(Array(BARS).fill(-1));
  for (const pattern of project.patterns) {
    while (pattern.length < PAD_COUNT) pattern.push(0);
  }
  while (project.settings.length < PAD_COUNT) project.settings.push(defaultPadSettings());
  project.kits ??= [project.kit || 'factory', 'empty', 'empty', 'empty'];
  project.bank ??= 0;
  return project;
}

export function songBars(project) {
  return Math.max(1, ...project.song.map((lane) => {
    for (let bar = lane.length - 1; bar >= 0; bar--) {
      if (lane[bar] >= 0) return bar + 1;
    }
    return 0;
  }));
}

export function hitsAt(project, pattern, tick) {
  const slot = storageSlot(tick);
  const bank = slot.triplet ? project.tripletPatterns?.[pattern] : project.patterns[pattern];
  return { bank, bit: 1 << slot.index };
}

export function notesAt(project, pattern, tick) {
  const slot = storageSlot(tick);
  return (slot.triplet ? project.tripletNotes : project.notes)?.[pattern]?.[slot.index] ?? [];
}

export function hasHit(project, pattern, pad, tick) {
  const { bank, bit } = hitsAt(project, pattern, tick);
  return Boolean(bank?.[pad] & bit);
}

export function writeHit(project, pattern, pad, tick, enabled) {
  const { bank, bit } = hitsAt(project, pattern, tick);
  bank[pad] = enabled ? bank[pad] | bit : bank[pad] & ~bit;
}

export function eachEvent(project, bar, step, callback, ticks = step * STRAIGHT) {
  if (bar < 0) {
    const pattern = project.active;
    const { bank, bit } = hitsAt(project, pattern, ticks);
    bank?.forEach((mask, pad) => {
      if (mask & bit) callback(pad, null);
    });
    for (const note of notesAt(project, pattern, ticks)) callback(note.pad, note);
    return;
  }
  for (let lane = 0; lane < LANES.length; lane++) {
    const pattern = project.song[lane][bar];
    if (pattern < 0 || pattern === undefined) continue;
    const first = lane * 4;
    const { bank, bit } = hitsAt(project, pattern, ticks);
    for (let pad = first; pad < first + 4; pad++) {
      if (bank?.[pad] & bit) callback(pad, null);
    }
    for (const note of notesAt(project, pattern, ticks)) {
      if (note.pad >= first && note.pad < first + 4) callback(note.pad, note);
    }
  }
}

export function hasEvents(project, song, loaded = () => true) {
  for (let bar = 0; bar < (song ? songBars(project) : 1); bar++) {
    for (const { tick } of rhythmFor(project).events) {
      let hit = false;
      eachEvent(project, song ? bar : -1, 0, (pad) => { if (loaded(pad)) hit = true; }, tick);
      if (hit) return true;
    }
  }
  return false;
}

export function noteSettings(settings, note, bpm) {
  return note ? {
    ...settings, pitch: settings.pitch + note.key - 60,
    volume: settings.volume * note.velocity / 100,
    gate: noteTicks(note) * 60 / (TICKS_PER_QUARTER * bpm),
  } : settings;
}
