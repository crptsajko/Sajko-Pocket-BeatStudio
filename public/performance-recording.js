import { rhythmFor, tickTime, TICKS_PER_QUARTER } from './rhythm.js';
import { ensurePatternBars, notesAt, PATTERN_BARS } from './song.js?v=groove.1';

import { recordedPosition } from './step-groove.js';

// Auto preserves the original routes for drum pads, 16 Levels and MIDI.
export function recordingTarget(choice, source) {
  if (choice !== 'auto') return choice;
  return source === 'pads' ? 'steps' : source === 'slices' ? 'slices' : 'piano';
}

// Its clock is independent of the playback transport. Silence before the first
// strike is not recorded; subsequent rests remain part of the performance.
export function createFreeRecording(project, pattern, startBar) {
  const { bpm, swing } = project;
  const rhythm = rhythmFor(project);
  const secondsPerBar = tickTime(rhythm.ticks, bpm);
  let origin;
  return {
    pattern,
    cursor(time) {
      if (origin === undefined) return null;
      const elapsed = Math.max(0, (time - origin) / 1000);
      const offset = Math.floor(elapsed / secondsPerBar);
      const bar = startBar + offset;
      return bar < PATTERN_BARS ? { bar, tick: (elapsed / secondsPerBar - offset) * rhythm.ticks } : null;
    },
    position(time, quantize) {
      origin ??= time;
      const elapsed = Math.max(0, (time - origin) / 1000);
      const offset = Math.floor(elapsed / secondsPerBar);
      const bar = startBar + offset;
      if (bar >= PATTERN_BARS) return null;
      const points = rhythm.steps.map(({ tick }) => ({ bar, tick, time: offset * secondsPerBar + tickTime(tick, bpm, swing) }));
      if (bar + 1 < PATTERN_BARS) points.push({ bar: bar + 1, tick: 0, time: (offset + 1) * secondsPerBar });
      return recordedPosition(points, elapsed, bpm, quantize);
    },
  };
}

export function captureDuration(project, pattern, bar, tick, ticks) {
  const rhythm = rhythmFor(project);
  const start = bar * rhythm.ticks + tick;
  const duration = Math.min(PATTERN_BARS * rhythm.ticks - start, Math.max(1, ticks));
  ensurePatternBars(project, pattern, Math.ceil((start + duration) / rhythm.ticks));
  return duration;
}

export function createNoteRecorder(project, onChange, clock = () => performance.now()) {
  const held = new Map();

  function release(token) {
    const press = held.get(token);
    if (!press) return;
    held.delete(token);
    const ticks = Math.max(1, Math.round((clock() - press.started) * press.ticksPerMs));
    press.change(ticks);
  }

  function track(token, change) {
    if (token === undefined) return;
    release(token);
    held.set(token, { change, started: clock(), ticksPerMs: project.bpm * TICKS_PER_QUARTER / 60000 });
  }

  return {
    track, release,
    press({ target, pad, key, velocity, pattern, bar, tick, token, oneShot = false, ticks, delay, loop }) {
      if (token !== undefined) release(token);
      const isSlice = target === 'slices';
      const length = captureDuration(project, pattern, bar, tick, ticks ?? (oneShot ? 3 : 1));
      const row = notesAt(project, pattern, tick, bar);
      const existing = row.findIndex((note) => Boolean(note.sliceRoll) === isSlice &&
        note.pad === pad && (isSlice || note.key === key));
      const note = {
        pad, key: isSlice ? 60 : key, velocity, ...(delay && { delay }), ticks: length,
        ...(isSlice ? { sliceRoll: true } : oneShot ? { oneShot: true } : {}),
        ...(loop && { loop: true }),
      };
      if (existing === -1) row.push(note);
      else row[existing] = note;
      if (token !== undefined && !oneShot) track(token, (length) => {
        if (!notesAt(project, pattern, tick, bar).includes(note)) return;
        const ticks = captureDuration(project, pattern, bar, tick, length);
        if (note.ticks === ticks) return;
        note.ticks = ticks;
        onChange();
      });
      onChange();
    },
    finish() {
      for (const token of held.keys()) release(token);
    },
  };
}

// The grid owns pointer capture, so replacing its cells while a note is held
// does not lose the release or stop a touchscreen user from playing a chord.
export function bindRollPresses(grid, selector, noteFrom, perform, preview) {
  const releases = new Map();
  grid.addEventListener('pointerdown', (event) => {
    const button = event.target.closest(selector);
    if (!button || event.button !== 0) return;
    const release = perform(noteFrom(button));
    if (!release) return;
    releases.set(event.pointerId, release);
    grid.setPointerCapture(event.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    grid.addEventListener(type, (event) => {
      const release = releases.get(event.pointerId);
      releases.delete(event.pointerId);
      if (release && grid.hasPointerCapture(event.pointerId)) grid.releasePointerCapture(event.pointerId);
      release?.();
    });
  }
  grid.addEventListener('click', (event) => {
    const button = event.target.closest(selector);
    if (!button) return;
    const note = noteFrom(button);
    if (event.detail === 0) {
      const release = perform(note);
      if (release) { setTimeout(release, 120); return; }
    }
    preview(note);
  });
}
