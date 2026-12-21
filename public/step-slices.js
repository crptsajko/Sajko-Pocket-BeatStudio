import { rhythmFor } from './rhythm.js';
import { hasHit, notesAt, writeHit } from './song.js?v=groove.1';

// A cell represents starts in its displayed interval. A different grid can
// put existing notes between its columns; those still belong to that cell.
export function sliceNotesInStep(project, pattern, bar, pad, tick) {
  const rhythm = rhythmFor(project);
  return rhythm.events
    .filter((event) => event.tick >= tick && event.tick < tick + rhythm.division)
    .flatMap((event) => notesAt(project, pattern, event.tick, bar)
      .filter((note) => note.sliceRoll && note.pad === pad)
      .map((note) => ({ tick: event.tick, note })));
}

export function stepHasEvent(project, pattern, bar, pad, tick) {
  return hasHit(project, pattern, pad, tick, bar) || sliceNotesInStep(project, pattern, bar, pad, tick).length > 0;
}

// The displayed cell can contain a regular hit and multiple slice notes.
// Clearing it removes exactly those events, leaving pitched notes untouched.
export function clearStepEvents(project, pattern, bar, pad, tick) {
  const slices = sliceNotesInStep(project, pattern, bar, pad, tick);
  const hit = hasHit(project, pattern, pad, tick, bar);
  if (hit) writeHit(project, pattern, pad, tick, false, bar);
  for (const item of slices) {
    const row = notesAt(project, pattern, item.tick, bar);
    row.splice(row.indexOf(item.note), 1);
  }
  return hit || slices.length > 0;
}
