import { PATTERN_COUNT, beatEnd, trimEvent, usedBeats, hitOptions } from './creative.js?v=studio.1';
import { replacePatternGroove, setStepGroove, stepGroove } from './step-groove.js?v=studio.1';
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

export function enableExtraPatterns(project) {
  for (let index = project.patterns.length; index < PATTERN_COUNT; index++) {
    const bar = emptyBar();
    for (const field of ['patterns', 'tripletPatterns', 'notes', 'tripletNotes']) project[field].push(bar[field]);
    project.patternLengths.push(1);
    project.extraBars.push(Array.from({ length: 3 }, emptyBar));
  }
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
  return Math.max(1, ...Object.keys(project.tools?.sceneSong ?? {}).map((bar) => Number(bar) + 1), ...project.song.map((lane) => {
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
  if (source !== target) {
    replacePatternGroove(project, target, source);
    if (project.xyAutomation) {
      const entries = Object.entries(project.xyAutomation);
      for (const [key] of entries) if (key.startsWith(target + ':')) delete project.xyAutomation[key];
      for (const [key, point] of entries) if (key.startsWith(source + ':')) project.xyAutomation[target + key.slice(1)] = [...point];
    }
    if (project.rowBars) for (let pad = 0; pad < PAD_COUNT; pad++) {
      const value = project.rowBars[source + ':' + pad];
      if (value) project.rowBars[target + ':' + pad] = value;
      else delete project.rowBars[target + ':' + pad];
    }
  }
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

export function rowPatternBar(project, pattern, pad, bar) {
  return bar % (project.rowBars?.[pattern + ':' + pad] || Infinity);
}

export function songBlocksForLane(project, lane) {
  const row = project.song[lane];
  const blocks = [];
  for (let start = 0; start < row.length;) {
    const pattern = row[start];
    if (pattern < 0) { start++; continue; }
    const beats = project.songCuts?.[lane + ':' + start];
    const limit = beats ? Math.ceil(beats / rhythmFor(project).pulses.length) : patternLength(project, pattern);
    let length = 1;
    while (length < limit && row[start + length] === pattern && !project.songCuts?.[lane + ':' + (start + length)]) length++;
    blocks.push({ lane, start, length, pattern, beats });
    start += length;
  }
  return blocks;
}

export function patternBeatsForLane(project, pattern, lane) {
  const rhythm = rhythmFor(project);
  let end = 0;
  const source = { ...project, active: pattern };
  for (let bar = 0; bar < patternLength(project, pattern); bar++) {
    for (const { tick } of rhythm.events) eachEvent(source, -1, 0, (pad, note, groove) => {
      if (Math.floor(pad / 4) !== lane) return;
      end = Math.max(end, bar * rhythm.ticks + tick + Math.max(1, note ? noteTicks(note) : groove?.gate ?? 1));
    }, tick, bar);
  }
  return Math.min(patternLength(project, pattern) * rhythm.pulses.length, usedBeats(rhythm, end));
}

export function songEndTick(project) {
  const rhythm = rhythmFor(project);
  let end = Math.max(0, ...Object.keys(project.tools?.sceneSong ?? {}).map((bar) => (Number(bar) + 1) * rhythm.ticks));
  for (let lane = 0; lane < LANES.length; lane++) {
    for (const clip of songBlocksForLane(project, lane)) {
      end = Math.max(end, clip.start * rhythm.ticks + Math.min(clip.length * rhythm.ticks,
        clip.beats ? beatEnd(rhythm, clip.beats) : Infinity));
    }
  }
  return end || rhythm.ticks;
}

export function automationAt(project, song, bar, tick, clips) {
  if (!project.xyAutomation) return;
  if (!song) return project.xyAutomation[project.active + ':' + bar + ':' + tick];
  // The lowest active lane with a gesture wins when multiple patterns overlap.
  const rhythm = rhythmFor(project);
  for (let lane = 0; lane < LANES.length; lane++) {
    const pattern = project.song[lane][bar];
    if (pattern < 0) continue;
    const clip = clips?.[lane]?.find(({ start, length }) => bar >= start && bar < start + length);
    const part = clip ? bar - clip.start : songPatternBar(project, lane, bar);
    if (clip?.beats && part * rhythm.ticks + tick >= beatEnd(rhythm, clip.beats)) continue;
    const point = project.xyAutomation[pattern + ':' + part + ':' + tick];
    if (point) return point;
  }
}

export function songPatternBar(project, lane, bar) {
  if (project.songCuts) {
    const block = songBlocksForLane(project, lane).find(({ start, length }) => bar >= start && bar < start + length);
    return block ? bar - block.start : 0;
  }
  const pattern = project.song[lane][bar];
  return songPatternOffset(project, lane, bar, pattern) % patternLength(project, pattern);
}

function songPatternOffset(project, lane, bar, pattern) {
  let start = bar;
  while (start > 0 && project.song[lane][start - 1] === pattern) start--;
  return bar - start;
}

export function eachEvent(project, bar, step, callback, ticks = step * STRAIGHT, patternBar = 0, clips, onlyLane, liveScene) {
  const emit = (pattern, part, first, last, remaining = Infinity, cycle, scenePads) => {
    if (remaining <= 0) return;
    const limits = project.rowBars;
    const { bank, bit } = hitsAt(project, pattern, ticks, part);
    const visit = (pad, note, groove) => {
      if (scenePads && !scenePads.includes(pad)) return;
      if (remaining === Infinity) callback(pad, note, groove, cycle);
      else {
        const edited = trimEvent(note, groove, remaining);
        callback(pad, edited.note, edited.groove, cycle);
      }
    };
    for (let pad = first; pad < last; pad++) {
      const sourceBar = limits ? rowPatternBar(project, pattern, pad, part) : part;
      const mask = sourceBar === part ? bank?.[pad] : hitsAt(project, pattern, ticks, sourceBar).bank?.[pad];
      if (mask & bit) visit(pad, null, stepGroove(project, pattern, sourceBar, ticks, pad));
      if (sourceBar !== part) for (const note of notesAt(project, pattern, ticks, sourceBar)) {
        if (note.pad === pad) visit(pad, note);
      }
    }
    for (const note of notesAt(project, pattern, ticks, part)) {
      if (note.pad >= first && note.pad < last && (!limits || rowPatternBar(project, pattern, note.pad, part) === part)) visit(note.pad, note);
    }
  };
  const scene = liveScene ?? project.tools?.sceneSong?.[bar];
  if (scene) {
    const length = patternLength(project, scene.pattern);
    const first = onlyLane === undefined ? 0 : onlyLane * 4;
    emit(scene.pattern, scene.part % length, first, onlyLane === undefined ? PAD_COUNT : first + 4, Infinity,
      Math.floor(scene.part / length), scene.pads);
    return;
  }
  if (bar < 0) { emit(project.active, patternBar, 0, PAD_COUNT); return; }
  for (let lane = 0; lane < LANES.length; lane++) {
    if (onlyLane !== undefined && onlyLane !== lane) continue;
    const pattern = project.song[lane][bar];
    if (pattern < 0 || pattern === undefined) continue;
    const clip = project.songCuts && (clips?.[lane] ?? songBlocksForLane(project, lane))
      .find(({ start, length }) => bar >= start && bar < start + length);
    const run = songPatternOffset(project, lane, bar, pattern);
    const offset = clip ? bar - clip.start : run;
    const cycle = Math.floor(run / patternLength(project, pattern));
    if (clip?.beats) {
      const rhythm = rhythmFor(project);
      emit(pattern, bar - clip.start, lane * 4, lane * 4 + 4, Math.min(clip.length * rhythm.ticks, beatEnd(rhythm, clip.beats)) - (bar - clip.start) * rhythm.ticks - ticks, cycle);
    } else emit(pattern, offset % patternLength(project, pattern), lane * 4, lane * 4 + 4, Infinity, cycle);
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
    ...settings, ...hitOptions(note), pitch: settings.pitch + note.key - 60,
    volume: settings.volume * note.velocity / 100,
    ...((note.sliceRoll || note.loop) && { loop: true }),
    ...(note.oneShot ? {} : { gate: noteTicks(note) * 60 / (TICKS_PER_QUARTER * bpm) }),
  } : settings;
}
