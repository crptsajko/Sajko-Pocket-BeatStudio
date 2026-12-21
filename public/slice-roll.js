import { bindHitCard } from './creative-ui.js?v=studio.1';
import { hitOptions } from './creative.js?v=studio.1';
import { appendNoteWave } from './clip-preview.js?v=studio.1';
import { bindRollPresses } from './performance-recording.js';
import { BANKS, padLabel, padSlots } from './banks.js';
import { notesAt, patternLength, visibleNotesByBar } from './song.js?v=studio.1';
import { noteTicks, rhythmFor } from './rhythm.js';
import { appendBeatRuler, viewStepWindow, bindGridArrows, revealCell } from './sequence-grid.js?v=studio.1';

// Muted/cleared pads may still be used by an existing pattern. Keep those slots reserved.
export function freeSlicePads(project, preferredBank, sourcePad, hasSound, count) {
  const reserved = new Set([sourcePad]);
  function collect({ patterns, tripletPatterns, notes, tripletNotes }) {
    for (const masks of [patterns, tripletPatterns]) masks.forEach((mask, slot) => { if (mask) reserved.add(slot); });
    for (const grid of [notes, tripletNotes]) for (const row of grid) for (const note of row) reserved.add(note.pad);
  }
  for (let pattern = 0; pattern < project.patterns.length; pattern++) {
    collect(Object.fromEntries(['patterns', 'tripletPatterns', 'notes', 'tripletNotes'].map((key) => [key, project[key][pattern]])));
    for (const bar of project.extraBars[pattern]) collect(bar);
  }
  const destinations = BANKS.flatMap((_, offset) => padSlots((preferredBank + offset) % BANKS.length))
    .filter((slot) => !reserved.has(slot) && !hasSound(slot));
  return destinations.length < count ? [] : destinations.slice(0, count);
}

const bounded = (value, fallback, min, max) =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? Math.round(value) : fallback));

export function editSliceNote(project, { pattern, bar, pad, tick, from, length, pitch, velocity, options }) {
  const rhythm = rhythmFor(project);
  const row = notesAt(project, pattern, tick, bar);
  const previous = from === undefined ? null : notesAt(project, pattern, from, bar);
  const target = row.findIndex((note) => note.sliceRoll && note.pad === pad);
  const old = previous?.findIndex((note) => note.sliceRoll && note.pad === pad) ?? -1;
  if (from !== undefined && (old < 0 || (from !== tick && target >= 0))) return null;
  const delay = from === tick ? previous?.[old]?.delay : undefined;
  const note = {
    ...hitOptions(options ?? previous?.[old]),
    ...((options ?? previous?.[old])?.repeats > 1 && { repeats: (options ?? previous[old]).repeats }),
    ...(delay && { delay }),
    pad, key: 60 + bounded(pitch, 0, -24, 24),
    ticks: bounded(length, 12, 1, (from === undefined ? 1 : patternLength(project, pattern) - bar) * rhythm.ticks - tick),
    velocity: bounded(velocity, 85, 1, 100), sliceRoll: true,
  };
  if (target >= 0) row[target] = note;
  else row.push(note);
  if (previous && previous !== row) previous.splice(old, 1);
  return note;
}

export function connectSliceRoll({ project, getName, hasSound, getSample, peaksFor, activeBank, editBar, goToBar, listen, perform, onChange, openSource, editHit }) {
  const $ = (id) => document.getElementById(id);
  const grid = $('slice-roll-grid');
  const sources = $('slice-roll-source');
  const start = $('slice-roll-step');
  const length = $('slice-roll-length');
  const pitch = $('slice-roll-pitch');
  const velocity = $('slice-roll-velocity');
  const apply = $('slice-roll-apply');
  const status = $('slice-roll-status');
  const tools = [...document.querySelectorAll('[data-slice-tool]')];
  let source = 'bank';
  let tool = 'draw';
  let selected;
  let clipboard;
  let pasting = false;
  let cursors = [];
  let gesture;
  let playingStep = -1;
  let playingBar = -1;
  bindGridArrows(grid, 'slice-pad', 'slice-step');
  bindRollPresses(grid, '[data-preview-slice]', (button) => ({
    pad: Number(button.dataset.previewSlice), key: 60, velocity: 85, ticks: 12, sliceRoll: true,
  }), ({ ticks, sliceRoll, ...note }) => perform(note, 'slices'), listen);

  function mark(step, bar) {
    playingStep = step;
    playingBar = bar;
    cursors.forEach((node) => node.classList.remove('current'));
    cursors = step >= 0 ? [...grid.querySelectorAll('[data-bar="' + bar + '"][data-slice-step="' + step + '"]')] : [];
    cursors.forEach((node) => node.classList.add('current'));
    if ($('seq-follow').checked && !$('sequence-page').hidden && !$('slices-view').hidden) revealCell($('slice-roll-scroll'), cursors[0]);
  }

  grid.addEventListener('sequence-bars-change', render);
  function render() {
    if (gesture || $('sequence-page').hidden || $('slices-view').hidden) return;
    const rhythm = rhythmFor(project);
    const pattern = project.active;
    const bar = editBar();
    const groups = new Map();
    for (const [slot, sample] of Object.entries(project.samples)) {
      if (!sample.slice || !hasSound(Number(slot))) continue;
      const { group, index, name } = sample.slice;
      if (!groups.has(group)) groups.set(group, { name, pads: [] });
      groups.get(group).pads.push({ pad: Number(slot), index });
    }
    if (!groups.has(source)) source = 'bank';
    sources.replaceChildren(new Option('Loaded pads · Bank ' + BANKS[activeBank()], 'bank'),
      ...[...groups].map(([id, set]) => new Option(set.name + ' · ' + set.pads.length + ' cuts', id)));
    sources.value = source;
    $('slice-open-source').hidden = !linkedSource();
    const pads = source === 'bank' ? padSlots(activeBank()).filter(hasSound).map((pad) => ({ pad })) :
      groups.get(source).pads.sort((a, b) => a.index - b.index);

    const view = $('slices-view');
    const { bars, columns } = viewStepWindow(project, pattern, bar, rhythm, view);
    const stepsByBar = new Map(bars.map((visibleBar) => [visibleBar, columns.filter((column) => column.bar === visibleBar)]));
    const barEvents = visibleNotesByBar(project, pattern, bars, rhythm, (note) => note.sliceRoll);
    for (const [visibleBar, notes] of barEvents) {
      const lanes = new Map(pads.map(({ pad }) => [pad, []]));
      for (const event of notes) lanes.get(event.note.pad)?.push(event);
      barEvents.set(visibleBar, lanes);
    }
    const events = barEvents.get(bar);
    if (selected && (selected.pattern !== pattern || selected.bar !== bar ||
      !events.get(selected.pad)?.some(({ tick }) => tick === selected.tick))) selected = undefined;
    start.max = rhythm.steps.length;
    apply.disabled = start.disabled = $('slice-copy').disabled = $('slice-card').disabled = !selected;
    $('slice-paste').disabled = !clipboard;
    $('slice-paste').setAttribute('aria-pressed', pasting);
    $('slice-roll-snap').disabled = true;
    if (selected) {
      const note = events.get(selected.pad).find(({ tick }) => tick === selected.tick).note;
      start.value = Math.floor(selected.tick / rhythm.division) + 1;
      length.max = (patternLength(project, pattern) - bar) * rhythm.ticks - selected.tick;
      length.value = noteTicks(note);
      pitch.value = note.key - 60;
      velocity.value = note.velocity;
      $('slice-roll-snap').disabled = !note.delay;
    } else {
      length.max = rhythm.ticks;
      if (Number(length.value) > rhythm.ticks) length.value = rhythm.ticks;
    }

    const focus = grid.contains(document.activeElement) ? document.activeElement.dataset : {};
    const content = document.createDocumentFragment();
    appendBeatRuler(content, rhythm, 'Slice', 'sliceStep', bars, columns.length);
    for (const { pad, index } of pads) {
      const label = index === undefined ? padLabel(pad) : 'Cut ' + String(index + 1).padStart(2, '0');
      const preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'seq-track';
      preview.textContent = label;
      preview.title = getName(pad);
      preview.setAttribute('aria-label', 'Preview ' + label + ' · ' + getName(pad));
      preview.dataset.previewSlice = pad;
      content.append(preview);
      for (const visibleBar of bars) {
      const lane = barEvents.get(visibleBar).get(pad).slice().reverse();
      for (const { step, tick, group } of stepsByBar.get(visibleBar)) {
        const end = Math.min(tick + rhythm.division, rhythm.ticks);
        const event = lane.find((entry) => entry.tick < end && entry.tick + noteTicks(entry.note) > tick);
        const head = event && event.tick >= tick;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'step' + (group % 2 ? ' alt' : '');
        cell.dataset.slicePad = pad;
        cell.dataset.sliceStep = step;
        cell.dataset.sliceCell = pad + ':' + step;
        cell.dataset.bar = visibleBar;
        if (step === 0) cell.classList.add('seq-bar-start');
        cell.setAttribute('aria-pressed', Boolean(event));
        cell.setAttribute('aria-label', label + ', bar ' + (visibleBar + 1) + ', step ' + (step + 1) + (event ? ', note ' + noteTicks(event.note) + ' ticks' : ''));
        if (event) appendNoteWave(cell, project, pad, event.note, event.tick, tick, end, getSample, peaksFor);
        if (head) {
          cell.classList.add('slice-start');
          const label = document.createElement('span');
          label.className = 'seq-note-label';
          label.textContent = noteTicks(event.note) + 't';
          cell.append(label);
        } else if (event) {
          cell.classList.add('slice-tail');
          const fill = document.createElement('span');
          fill.className = 'slice-tail-fill';
          fill.style.width = Math.min(100, (event.tick + noteTicks(event.note) - tick) / (end - tick) * 100) + '%';
          cell.append(fill);
        }
        if (event && selected?.pad === pad && selected.bar === event.originBar && selected.tick === event.originTick) cell.classList.add('slice-selected');
        if (event && visibleBar === bar && event.originBar === bar && tool === 'select' && !pasting) {
          cell.classList.add('slice-draggable');
          const tailTick = event.tick + noteTicks(event.note);
          if (tailTick <= end) {
            const grip = document.createElement('span');
            grip.className = 'slice-resize';
            grip.title = 'Drag to resize';
            grip.style.setProperty('--note-end', Math.max(0, (tailTick - tick) / (end - tick) * 100) + '%');
            cell.append(grip);
          }
          cell.addEventListener('pointerdown', (pointer) => {
            if (gesture || pointer.button !== 0) return;
            const next = cell.nextElementSibling;
            const rect = cell.getBoundingClientRect();
            const stepWidth = next?.dataset.slicePad === String(pad)
              ? next.getBoundingClientRect().left - rect.left : rect.width + parseFloat(getComputedStyle(grid).columnGap);
            gesture = { pattern, bar, pad, tick: event.tick, note: event.note, stepWidth, rhythm,
              id: pointer.pointerId, x: pointer.clientX, left: grid.getBoundingClientRect().left,
              resize: pointer.target.classList.contains('slice-resize') };
            grid.setPointerCapture(pointer.pointerId);
          });
        }
        cell.addEventListener('click', () => {
          status.textContent = '';
          if (pasting) {
            if (barEvents.get(visibleBar).get(pad).some((entry) => entry.tick === tick)) {
              status.textContent = 'Choose an empty step.';
              return;
            }
            const note = editSliceNote(project, { pattern, bar: visibleBar, pad, tick, ...clipboard });
            pasting = false;
            selectTool('select');
            selected = { pattern, bar: visibleBar, pad, tick };
            status.textContent = 'Note pasted.';
            if (visibleBar !== bar) { onChange(); listen(note); goToBar(visibleBar); return; }
            onChange();
            listen(note);
          } else if (event && tool === 'select') {
            selected = { pattern, bar: event.originBar, pad, tick: event.originTick };
            if (event.originBar !== bar) { goToBar(event.originBar); return; }
          } else if (event && (tool === 'draw' || tool === 'erase')) {
            const row = notesAt(project, pattern, event.originTick, event.originBar);
            const index = row.indexOf(event.note);
            if (index >= 0) row.splice(index, 1);
            if (selected?.pad === pad && selected.bar === event.originBar && selected.tick === event.originTick) selected = undefined;
            onChange();
          } else if (tool === 'draw') {
            const note = write({ pattern, bar: visibleBar, pad, tick });
            selected = undefined;
            listen(note);
          } else return;
          render();
        });
        content.append(cell);
      }
      }
    }
    $('slice-roll-scroll').hidden = !pads.length;
    $('slice-roll-hint').textContent = pads.length ?
      (tool === 'draw' ? 'Tap to add or remove a cut. Use Select to move it or resize its right edge.' :
        'Use Select to drag a note or its right edge. A quarter note is 12 ticks. Longer notes loop the cut.') :
      'No sounds in this bank. In Sample Editor, add markers and choose Send cuts to Slice Roll.';
    grid.style.setProperty('--step-count', columns.length);
    grid.replaceChildren(content);
    if (focus.sliceCell) grid.querySelector('[data-slice-cell="' + focus.sliceCell + '"][data-bar="' + focus.bar + '"]')?.focus({ preventScroll: true });
    if (focus.previewSlice) grid.querySelector('[data-preview-slice="' + focus.previewSlice + '"]')?.focus({ preventScroll: true });
    mark(playingStep, playingBar);
  }

  function dragTarget(pointer, drag) {
    const { rhythm, stepWidth, x, left, note, tick, resize } = drag;
    const pixels = pointer.clientX - x + left - grid.getBoundingClientRect().left;
    const delta = pixels / stepWidth;
    const steps = Math.round(delta);
    const index = bounded(Math.floor(tick / rhythm.division) + steps, 0, 0, rhythm.steps.length - 1);
    return resize
      ? { tick, length: bounded(noteTicks(note) + delta * rhythm.division, noteTicks(note), 1, rhythm.ticks - tick) }
      : { tick: steps ? rhythm.steps[index].tick : tick,
          length: noteTicks(note) };
  }

  grid.addEventListener('pointermove', (pointer) => {
    if (gesture?.id !== pointer.pointerId) return;
    if (Math.abs(pointer.clientX - gesture.x) >= 5) gesture.moved = true;
    if (!gesture.moved) return;
    const next = dragTarget(pointer, gesture);
    const end = next.tick + next.length;
    const cells = grid.querySelectorAll('[data-slice-pad="' + gesture.pad + '"]');
    cells.forEach((cell) => {
      const tick = gesture.rhythm.steps[Number(cell.dataset.sliceStep)].tick;
      cell.classList.toggle('slice-drag-ghost', Number(cell.dataset.bar) === gesture.bar && tick < end && tick + gesture.rhythm.division > next.tick);
    });
    status.textContent = 'Step ' + (Math.floor(next.tick / gesture.rhythm.division) + 1) + ' · ' + next.length + ' ticks';
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) grid.addEventListener(type, (pointer) => {
    const drag = gesture;
    if (drag?.id !== pointer.pointerId) return;
    gesture = undefined;
    if (type === 'pointerup' && drag.pattern === project.active && drag.bar === editBar()) {
      const { note, pattern, bar, pad, tick } = drag;
      selected = { pattern, bar, pad, tick };
      if (drag.moved) {
        const next = dragTarget(pointer, drag);
        if (next.tick !== tick || next.length !== noteTicks(note)) {
          const updated = editSliceNote(project, { ...selected, from: tick, ...next, pitch: note.key - 60, velocity: note.velocity });
          if (updated) {
            selected.tick = next.tick;
            status.textContent = 'Updated · ' + updated.ticks + ' ticks.';
            onChange();
          } else status.textContent = 'There is already a note on that step. Choose a free step.';
        }
      } else status.textContent = '';
    } else status.textContent = '';
    render();
  });

  grid.addEventListener('sequence-zoom-cancel', () => {
    if (!gesture) return;
    gesture = undefined;
    grid.querySelectorAll('.slice-drag-ghost').forEach((cell) => cell.classList.remove('slice-drag-ghost'));
  });
  grid.addEventListener('sequence-zoom-end', render);

  function linkedSource() {
    if (project.draft?.sample.cutSource?.group === source) return { pad: null };
    for (const [pad, sample] of Object.entries(project.samples)) {
      if (sample.cutSource?.group === source) return { pad: Number(pad) };
    }
  }
  $('slice-open-source').addEventListener('click', () => {
    const original = linkedSource();
    if (original) openSource(original.pad);
  });
  $('slice-roll-snap').addEventListener('click', () => {
    if (!selected) return;
    const { pad, pattern, bar, tick } = selected;
    const note = notesAt(project, pattern, tick, bar).find((entry) => entry.sliceRoll && entry.pad === pad);
    if (!note?.delay) return;
    delete note.delay;
    onChange();
    render();
  });
  function openSliceCard(pad, note) {
    if (!note) return false;
    editHit(pad, note, (options) => {
      for (const field of ['chance', 'tune', 'pan', 'cutoff', 'sliceIndex', 'every', 'cycle']) delete note[field];
      Object.assign(note, options);
      render();
    }, (getSample(pad)?.loopSlices?.bounds.length ?? 1) - 1);
    return true;
  }
  $('slice-card').addEventListener('click', () => {
    if (!selected) return;
    const { pad, pattern, bar, tick } = selected;
    openSliceCard(pad, notesAt(project, pattern, tick, bar).find((note) => note.sliceRoll && note.pad === pad));
  });
  bindHitCard(grid, 'button[aria-pressed=true][data-slice-pad]', (cell) => {
    const { slicePad, bar, sliceStep } = cell.dataset;
    const rhythm = rhythmFor(project);
    const tick = rhythm.steps[Number(sliceStep)].tick;
    const match = visibleNotesByBar(project, project.active, [Number(bar)], rhythm,
      (note) => note.sliceRoll && note.pad === Number(slicePad)).get(Number(bar))
      .findLast((item) => item.tick < tick + rhythm.division && item.tick + noteTicks(item.note) > tick);
    return openSliceCard(Number(slicePad), match?.note);
  });

  $('slice-copy').addEventListener('click', () => {
    if (!selected) return;
    const { pad, pattern, bar, tick } = selected;
    const note = notesAt(project, pattern, tick, bar).find((entry) => entry.sliceRoll && entry.pad === pad);
    if (!note) return;
    clipboard = { length: noteTicks(note), pitch: note.key - 60, velocity: note.velocity, options: note };
    status.textContent = 'Note copied.';
    render();
  });
  $('slice-paste').addEventListener('click', () => {
    pasting = !pasting;
    status.textContent = pasting ? 'Tap an empty step to paste on that row.' : '';
    render();
  });

  document.querySelectorAll('[data-slice-length]').forEach((button) => button.addEventListener('click', () => {
    length.value = Math.min(Number(button.dataset.sliceLength), Number(length.max));
    if (selected) apply.click();
  }));

  function write(context) {
    const note = editSliceNote(project, { ...context, length: length.valueAsNumber, pitch: pitch.valueAsNumber, velocity: velocity.valueAsNumber });
    if (note) onChange();
    return note;
  }

  function destinationTick(rhythm) {
    const step = Number(start.value);
    return step === Math.floor(selected.tick / rhythm.division) + 1 ? selected.tick : rhythm.steps[step - 1].tick;
  }
  start.addEventListener('input', () => {
    if (!selected || !start.value || !start.validity.valid) return;
    const rhythm = rhythmFor(project);
    length.max = (patternLength(project, selected.pattern) - selected.bar) * rhythm.ticks - destinationTick(rhythm);
  });
  apply.addEventListener('click', () => {
    if (!selected || !start.validity.valid || !start.value) return;
    const rhythm = rhythmFor(project);
    if (!length.value || !Number.isInteger(length.valueAsNumber) || length.valueAsNumber < 1 ||
        !pitch.validity.valid || !velocity.validity.valid) return;
    const tick = destinationTick(rhythm);
    const note = write({ ...selected, from: selected.tick, tick });
    if (!note) { status.textContent = 'There is already a note on that step. Choose a free step.'; return; }
    selected.tick = tick;
    status.textContent = 'Updated · ' + note.ticks + ' ticks.';
    listen(note);
    render();
  });
  sources.addEventListener('change', () => { source = sources.value; selected = undefined; status.textContent = ''; render(); });
  function selectTool(next) {
    tool = next;
    pasting = false;
    if (tool !== 'select') selected = undefined;
    tools.forEach((button) => button.setAttribute('aria-pressed', button.dataset.sliceTool === tool));
  }
  tools.forEach((button) => button.addEventListener('click', () => { selectTool(button.dataset.sliceTool); status.textContent = ''; render(); }));
  return { render, mark, open(group) { source = group; selectTool('draw'); status.textContent = ''; render(); } };
}
