import { BANKS, padLabel, padSlots } from './banks.js';
import { notesAt } from './song.js';
import { noteTicks, rhythmFor } from './rhythm.js';
import { appendBeatRuler, bindGridArrows, revealCell } from './sequence-grid.js';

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

export function editSliceNote(project, { pattern, bar, pad, tick, from, length, pitch, velocity }) {
  const rhythm = rhythmFor(project);
  const row = notesAt(project, pattern, tick, bar);
  const previous = from === undefined ? null : notesAt(project, pattern, from, bar);
  const target = row.findIndex((note) => note.sliceRoll && note.pad === pad);
  const old = previous?.findIndex((note) => note.sliceRoll && note.pad === pad) ?? -1;
  if (from !== undefined && (old < 0 || (from !== tick && target >= 0))) return null;
  const note = {
    pad, key: 60 + bounded(pitch, 0, -24, 24),
    ticks: bounded(length, 12, 1, rhythm.ticks - tick),
    velocity: bounded(velocity, 85, 1, 100), sliceRoll: true,
  };
  if (target >= 0) row[target] = note;
  else row.push(note);
  if (previous && previous !== row) previous.splice(old, 1);
  return note;
}

export function connectSliceRoll({ project, getName, hasSound, activeBank, editBar, listen, onChange }) {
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
  let cursors = [];
  let playingStep = -1;
  let playingBar = -1;
  bindGridArrows(grid, 'slice-pad', 'slice-step');

  function mark(step, bar) {
    playingStep = step;
    playingBar = bar;
    cursors.forEach((node) => node.classList.remove('current'));
    cursors = step >= 0 && bar === editBar() ? [...grid.querySelectorAll('[data-slice-step="' + step + '"]')] : [];
    cursors.forEach((node) => node.classList.add('current'));
    if ($('seq-follow').checked && !$('sequence-page').hidden && !$('slices-view').hidden) revealCell($('slice-roll-scroll'), cursors[0]);
  }

  function render() {
    if ($('sequence-page').hidden || $('slices-view').hidden) return;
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
    const pads = source === 'bank' ? padSlots(activeBank()).filter(hasSound).map((pad) => ({ pad })) :
      groups.get(source).pads.sort((a, b) => a.index - b.index);

    const events = new Map(pads.map(({ pad }) => [pad, []]));
    for (const { tick } of rhythm.events) for (const note of notesAt(project, pattern, tick, bar)) {
      if (note.sliceRoll) events.get(note.pad)?.push({ tick, note });
    }
    if (selected && (selected.pattern !== pattern || selected.bar !== bar ||
      !events.get(selected.pad)?.some(({ tick }) => tick === selected.tick))) selected = undefined;
    start.max = rhythm.steps.length;
    apply.disabled = start.disabled = !selected;
    if (selected) {
      const note = events.get(selected.pad).find(({ tick }) => tick === selected.tick).note;
      start.value = Math.floor(selected.tick / rhythm.division) + 1;
      length.max = rhythm.ticks - selected.tick;
      length.value = noteTicks(note);
      pitch.value = note.key - 60;
      velocity.value = note.velocity;
    } else {
      length.max = rhythm.ticks;
      if (Number(length.value) > rhythm.ticks) length.value = rhythm.ticks;
    }

    const focus = grid.contains(document.activeElement) ? document.activeElement.dataset.sliceCell : '';
    const content = document.createDocumentFragment();
    appendBeatRuler(content, rhythm, 'Slice', 'sliceStep');
    for (const { pad, index } of pads) {
      const label = index === undefined ? padLabel(pad) : 'Cut ' + String(index + 1).padStart(2, '0');
      const preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'seq-track';
      preview.textContent = label;
      preview.title = getName(pad);
      preview.setAttribute('aria-label', 'Preview ' + label + ' · ' + getName(pad));
      preview.addEventListener('click', () => listen({ pad, key: 60, velocity: 85, ticks: 12, sliceRoll: true }));
      content.append(preview);
      const lane = events.get(pad).slice().reverse();
      for (const [step, { tick, group }] of rhythm.steps.entries()) {
        const end = Math.min(tick + rhythm.division, rhythm.ticks);
        const event = lane.find((entry) => entry.tick < end && entry.tick + noteTicks(entry.note) > tick);
        const head = event && event.tick >= tick;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'step' + (group % 2 ? ' alt' : '');
        cell.dataset.slicePad = pad;
        cell.dataset.sliceStep = step;
        cell.dataset.sliceCell = pad + ':' + step;
        cell.setAttribute('aria-pressed', Boolean(head));
        cell.setAttribute('aria-label', label + ', step ' + (step + 1) + (event ? ', note ' + noteTicks(event.note) + ' ticks' : ''));
        if (head) {
          cell.classList.add('slice-start');
          cell.textContent = noteTicks(event.note) + 't';
        } else if (event) {
          cell.classList.add('slice-tail');
          const fill = document.createElement('span');
          fill.className = 'slice-tail-fill';
          fill.style.width = Math.min(100, (event.tick + noteTicks(event.note) - tick) / (end - tick) * 100) + '%';
          cell.append(fill);
        }
        if (event && selected?.pad === pad && selected.tick === event.tick) cell.classList.add('slice-selected');
        cell.addEventListener('click', () => {
          status.textContent = '';
          if (tool === 'draw') {
            const note = write({ pattern, bar, pad, tick });
            selected = undefined;
            listen(note);
          } else if (event && tool === 'select') {
            selected = { pattern, bar, pad, tick: event.tick };
          } else if (event && tool === 'erase') {
            const row = notesAt(project, pattern, event.tick, bar);
            row.splice(row.indexOf(event.note), 1);
            if (selected?.pad === pad && selected.tick === event.tick) selected = undefined;
            onChange();
          } else return;
          render();
        });
        content.append(cell);
      }
    }
    $('slice-roll-scroll').hidden = !pads.length;
    $('slice-roll-hint').textContent = pads.length ?
      'A quarter note is 12 ticks. Longer notes loop the cut. Select a note to change its start or length.' :
      'No sounds in this bank. In Sample Editor, add markers and choose Send cuts to Slice Roll.';
    grid.style.setProperty('--step-count', rhythm.steps.length);
    grid.replaceChildren(content);
    if (focus) grid.querySelector('[data-slice-cell="' + focus + '"]')?.focus({ preventScroll: true });
    mark(playingStep, playingBar);
  }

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
    length.max = rhythm.ticks - destinationTick(rhythm);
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
    if (tool !== 'select') selected = undefined;
    tools.forEach((button) => button.setAttribute('aria-pressed', button.dataset.sliceTool === tool));
  }
  tools.forEach((button) => button.addEventListener('click', () => { selectTool(button.dataset.sliceTool); status.textContent = ''; render(); }));
  return { render, mark, open(group) { source = group; selectTool('draw'); status.textContent = ''; render(); } };
}
