import { replacePatternGroove, setStepGroove, stepGroove } from './step-groove.js';
import { MAX_STRAIGHT_STEPS, MAX_TRIPLET_STEPS, MAX_SEQUENCE_BARS, STRAIGHT, rhythmFor, noteTicks, storageSlot, TICKS_PER_QUARTER } from './rhythm.js';
import { BANKS, PAD_COUNT, defaultPadSettings } from './banks.js';

const groups = ['Drums · 01–04', 'Percussion · 05–08', 'Tones · 09–12', 'Bass & loops · 13–16'];
export const LANES = BANKS.flatMap((bank) => groups.map((group) => bank + ' · ' + group));
export const BARS = MAX_SEQUENCE_BARS;
export const PATTERN_BARS = MAX_SEQUENCE_BARS;
export const blankNotes = (length = MAX_STRAIGHT_STEPS) => Array.from({ length }, () => []);
export const emptySong = () => Array.from({ length: LANES.length }, () => Array(BARS).fill(-1));
export const emptyBar = () => ({
  patterns: Array(PAD_COUNT).fill(0), tripletPatterns: Array(PAD_COUNT).fill(0),
  notes: blankNotes(), tripletNotes: blankNotes(MAX_TRIPLET_STEPS),
});
export const patternLength = (project, pattern) => project.patternLengths?.[pattern] ?? 1;

export function upgradeProject(project) {
  project.notes ??= project.patterns.map(() => blankNotes());
  for (const row of project.notes) while (row.length < MAX_STRAIGHT_STEPS) row.push([]);
  project.tripletNotes ??= project.patterns.map(() => blankNotes(MAX_TRIPLET_STEPS));
  project.tripletPatterns ??= project.patterns.map(() => Array(PAD_COUNT).fill(0));
  project.song ??= emptySong();
  while (project.song.length < LANES.length) project.song.push(Array(BARS).fill(-1));
  for (const lane of project.song) while (lane.length < BARS) lane.push(-1);
  project.patternLengths ??= Array(4).fill(1);
  project.extraBars ??= Array.from({ length: 4 }, () => Array.from({ length: 3 }, emptyBar));
  for (let pattern = 0; pattern < project.patterns.length; pattern++) ensurePatternBars(project, pattern, patternLength(project, pattern));
  for (const pattern of project.patterns) {
    while (pattern.length < PAD_COUNT) pattern.push(0);
  }
  while (project.settings.length < PAD_COUNT) project.settings.push(defaultPadSettings());
  project.kits ??= [project.kit || 'factory', 'empty', 'empty', 'empty'];
  project.bank ??= 0;
  return project;
}

export function ensurePatternBars(project, pattern, length) {
  const bars = project.extraBars[pattern];
  const end = Math.min(length, PATTERN_BARS);
  while (bars.length < end - 1) bars.push(emptyBar());
  project.patternLengths[pattern] = Math.max(patternLength(project, pattern), end);
}

// Scan note starts once for the visible window, including earlier sustained notes.
export function visibleNotesByBar(project, pattern, bars, rhythm, accepts = () => true) {
  const result = new Map(bars.map((bar) => [bar, []]));
  const first = bars[0];
  const last = bars.at(-1);
  for (let originBar = 0; originBar <= last; originBar++) {
    for (const { tick: originTick } of rhythm.events) {
      for (const note of notesAt(project, pattern, originTick, originBar)) {
        if (!accepts(note)) continue;
        const end = originBar + Math.ceil((originTick + noteTicks(note)) / rhythm.ticks);
        for (let bar = Math.max(originBar, first); bar < end && bar <= last; bar++) {
          result.get(bar)?.push({ note, tick: (originBar - bar) * rhythm.ticks + originTick, originBar, originTick });
        }
      }
    }
  }
  return result;
}

export function songBars(project) {
  return Math.max(1, ...project.song.map((lane) => {
    for (let bar = lane.length - 1; bar >= 0; bar--) {
      if (lane[bar] >= 0) return bar + 1;
    }
    return 0;
  }));
}

function barData(project, pattern, bar) {
  return bar === 0 ? null : project.extraBars?.[pattern]?.[bar - 1];
}

export function hitsAt(project, pattern, tick, bar = 0) {
  const slot = storageSlot(tick);
  const extra = barData(project, pattern, bar);
  const bank = bar ? extra?.[slot.triplet ? 'tripletPatterns' : 'patterns'] :
    slot.triplet ? project.tripletPatterns?.[pattern] : project.patterns[pattern];
  return { bank, bit: 1 << slot.index };
}

export function notesAt(project, pattern, tick, bar = 0) {
  const slot = storageSlot(tick);
  const extra = barData(project, pattern, bar);
  return (bar ? extra?.[slot.triplet ? 'tripletNotes' : 'notes'] :
    (slot.triplet ? project.tripletNotes : project.notes)?.[pattern])?.[slot.index] ?? [];
}

export function hasHit(project, pattern, pad, tick, bar = 0) {
  const { bank, bit } = hitsAt(project, pattern, tick, bar);
  return Boolean(bank?.[pad] & bit);
}

export function writeHit(project, pattern, pad, tick, enabled, bar = 0) {
  const { bank, bit } = hitsAt(project, pattern, tick, bar);
  bank[pad] = enabled ? bank[pad] | bit : bank[pad] & ~bit;
  if (!enabled) setStepGroove(project, pattern, bar, tick, pad, 0, 1);
}

export function patternHasData(project, pattern) {
  return project.patterns[pattern].some(Boolean) || project.tripletPatterns[pattern].some(Boolean) ||
    project.notes[pattern].some((row) => row.length) || project.tripletNotes[pattern].some((row) => row.length) ||
    project.extraBars?.[pattern]?.some((bar) => bar.patterns.some(Boolean) || bar.tripletPatterns.some(Boolean) ||
      bar.notes.some((row) => row.length) || bar.tripletNotes.some((row) => row.length));
}

export function copyPattern(project, source, target) {
  if (source !== target) replacePatternGroove(project, target, source);
  for (const field of ['patterns', 'tripletPatterns']) project[field][target] = [...project[field][source]];
  for (const field of ['notes', 'tripletNotes']) {
    project[field][target] = project[field][source].map((row) => row.map((note) => ({ ...note })));
  }
  project.patternLengths[target] = patternLength(project, source);
  project.extraBars[target] = project.extraBars[source].map((bar) => ({
    patterns: [...bar.patterns], tripletPatterns: [...bar.tripletPatterns],
    notes: bar.notes.map((row) => row.map((note) => ({ ...note }))),
    tripletNotes: bar.tripletNotes.map((row) => row.map((note) => ({ ...note }))),
  }));
}

export function songPatternBar(project, lane, bar) {
  const pattern = project.song[lane][bar];
  let start = bar;
  while (start > 0 && project.song[lane][start - 1] === pattern) start--;
  return (bar - start) % patternLength(project, pattern);
}

export function eachEvent(project, bar, step, callback, ticks = step * STRAIGHT, patternBar = 0) {
  if (bar < 0) {
    const pattern = project.active;
    const { bank, bit } = hitsAt(project, pattern, ticks, patternBar);
    bank?.forEach((mask, pad) => {
      if (mask & bit) callback(pad, null, stepGroove(project, pattern, patternBar, ticks, pad));
    });
    for (const note of notesAt(project, pattern, ticks, patternBar)) callback(note.pad, note);
    return;
  }
  for (let lane = 0; lane < LANES.length; lane++) {
    const pattern = project.song[lane][bar];
    if (pattern < 0 || pattern === undefined) continue;
    const first = lane * 4;
    const part = songPatternBar(project, lane, bar);
    const { bank, bit } = hitsAt(project, pattern, ticks, part);
    for (let pad = first; pad < first + 4; pad++) {
      if (bank?.[pad] & bit) callback(pad, null, stepGroove(project, pattern, part, ticks, pad));
    }
    for (const note of notesAt(project, pattern, ticks, part)) {
      if (note.pad >= first && note.pad < first + 4) callback(note.pad, note);
    }
  }
}

export function hasEvents(project, song, loaded = () => true) {
  for (let bar = 0; bar < (song ? songBars(project) : patternLength(project, project.active)); bar++) {
    for (const { tick } of rhythmFor(project).events) {
      let hit = false;
      eachEvent(project, song ? bar : -1, 0, (pad) => { if (loaded(pad)) hit = true; }, tick, bar);
      if (hit) return true;
    }
  }
  return false;
}

export function noteSettings(settings, note, bpm) {
  return note ? {
    ...settings, pitch: settings.pitch + note.key - 60,
    volume: settings.volume * note.velocity / 100,
    ...((note.sliceRoll || note.loop) && { loop: true }),
    ...(note.oneShot ? {} : { gate: noteTicks(note) * 60 / (TICKS_PER_QUARTER * bpm) }),
  } : settings;
}
