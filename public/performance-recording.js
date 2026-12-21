import { rhythmFor, TICKS_PER_QUARTER } from './rhythm.js';
import { notesAt } from './song.js?v=groove.1';

// Auto preserves the original routes for drum pads, 16 Levels and MIDI.
export function recordingTarget(choice, source) {
  if (choice !== 'auto') return choice;
  return source === 'pads' ? 'steps' : source === 'slices' ? 'slices' : 'piano';
}

export function createNoteRecorder(project, onChange, clock = () => performance.now()) {
  const held = new Map();

  function release(token) {
    const press = held.get(token);
    if (!press) return;
    held.delete(token);
    const { note, row, started, ticksPerMs, maximum } = press;
    if (!row.includes(note) || !notesAt(project, press.pattern, press.tick, press.bar).includes(note)) return;
    const ticks = Math.min(maximum, Math.max(1, Math.round((clock() - started) * ticksPerMs)));
    if (note.ticks === ticks) return;
    note.ticks = ticks;
    onChange();
  }

  return {
    press({ target, pad, key, velocity, pattern, bar, tick, token, oneShot = false, ticks, delay }) {
      if (token !== undefined) release(token);
      const rhythm = rhythmFor(project);
      const maximum = rhythm.ticks - tick;
      const isSlice = target === 'slices';
      const row = notesAt(project, pattern, tick, bar);
      const existing = row.findIndex((note) => Boolean(note.sliceRoll) === isSlice &&
        note.pad === pad && (isSlice || note.key === key));
      const note = {
        pad, key: isSlice ? 60 : key, velocity, ...(delay && { delay }),
        ticks: Math.min(maximum, ticks ?? (oneShot ? 3 : 1)),
        ...(isSlice ? { sliceRoll: true } : oneShot ? { oneShot: true } : {}),
      };
      if (existing === -1) row.push(note);
      else row[existing] = note;
      if (token !== undefined && !oneShot) {
        held.set(token, { note, row, pattern, bar, tick, started: clock(), maximum,
          ticksPerMs: project.bpm * TICKS_PER_QUARTER / 60000 });
      }
      onChange();
    },
    release,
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
