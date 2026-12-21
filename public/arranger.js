import { bindHitCard } from './creative-ui.js?v=studio.1';
import { appendNoteWave, appendSongPreview } from './clip-preview.js?v=studio.1';
import { bindRollPresses } from './performance-recording.js';
import { rhythmFor, noteTicks, TRIPLET } from './rhythm.js';
import { connectSliceRoll } from './slice-roll.js?v=studio.1';
import { padSlots, padLabel } from './banks.js';
import { BARS, LANES, blankNotes, notesAt, patternLength, visibleNotesByBar, patternBeatsForLane, songBlocksForLane } from './song.js?v=studio.1';
import { clamp, PATTERNS } from './audio.js?v=studio.1';
import { appendBeatRuler, viewStepWindow, bindGridArrows, moveSongBlock, revealCell } from './sequence-grid.js?v=studio.1';

const KEYS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const color = (index) => 'var(--pad-' + (index + 1) + ')';
const noteLabel = (note) => KEYS[note % 12] + (Math.floor(note / 12) - 1);

export function connectArranger({ project, getName, hasSound, getSample, peaksFor, selectedPad, activeBank, selectPad, onChange, onMode, listen, perform, editBar, goToBar, announce, openSliceSource, editHit }) {
  const $ = (id) => document.getElementById(id);
  const tabs = [...document.querySelectorAll('[data-mode]')];
  const timeline = $('song-grid');
  const piano = $('piano-grid');
  const palette = $('song-palette');
  const slices = connectSliceRoll({ project, getName, hasSound, getSample, peaksFor, activeBank, editBar, goToBar, listen, perform, onChange, openSource: openSliceSource, editHit });
  bindGridArrows(piano, 'note-key', 'piano-step');
  bindRollPresses(piano, '[data-play-key]', (button) => ({
    pad: selectedPad(), key: Number(button.dataset.playKey), velocity: 85,
  }), (note) => perform(note, 'piano'), (note) => listen({ ...note, length: 4 }));
  bindGridArrows(timeline, 'lane', 'slot');
  let mode = 'steps';
  let pianoTool = 'draw';
  let selectedNote;
  let pianoDrag;
  let suppressPianoClick = false;
  let songBar = -1;
  let pianoStep = -1;
  let playingPatternBar = -1;
  let songCursor;
  let pianoCursors = [];
  let songTool = 'place';
  let paintPattern = 0;
  let moveSource;
  let resizeSource;
  const resizeForm = $('song-resize');
  const resizeBeats = $('song-clip-beats');
  let drag;
  let suppressClick = false;

  function songHint() {
    $('song-hint').textContent = songTool === 'resize' ? 'Tap a clip and edit its beat length.' : songTool === 'erase' ? 'Tap a filled cell to erase a clip or legacy bar.' :
      songTool === 'move' ? (moveSource ? 'Now tap a destination.' : 'Drag a block, or tap it and then tap a destination.') :
      'Tap an empty bar to place pattern ' + PATTERNS[paintPattern] + '. Play and export use Song.';
  }

  const tools = [...PATTERNS.map((name, index) => ({ label: name, tool: 'place', index, aria: 'Place pattern ' + name })),
    { label: 'Move', tool: 'move', aria: 'Move a song block' }, { label: 'Erase', tool: 'erase', aria: 'Erase a song clip or bar' },
    { label: 'Resize', tool: 'resize', aria: 'Resize clip in beats' }];
  const paletteButtons = tools.map(({ label, tool, index, aria }, i) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'secondary';
    node.textContent = label;
    node.setAttribute('aria-label', aria);
    node.setAttribute('aria-pressed', i === 0);
    if (tool === 'place') node.style.setProperty('--clip-color', color(index));
    node.addEventListener('click', () => {
      songTool = tool;
      if (tool === 'place') paintPattern = index;
      moveSource = resizeSource = undefined;
      paletteButtons.forEach((item) => item.setAttribute('aria-pressed', item === node));
      renderSong();
    });
    palette.append(node);
    return node;
  });

  function blocks(lane) {
    return songBlocksForLane(project, lane);
  }

  function blockAt(lane, bar) {
    const block = blocks(lane).find(({ start, length }) => bar >= start && bar < start + length);
    return block && { lane, ...block };
  }

  function cellAtPoint(event) {
    return document.elementFromPoint(event.clientX, event.clientY)?.closest('#song-grid button[data-lane]');
  }

  timeline.addEventListener('pointerdown', (event) => {
    suppressClick = false;
    const cell = event.target.closest('button[data-lane]');
    if (songTool !== 'move' || drag || event.button !== 0 || !cell) return;
    const source = blockAt(Number(cell.dataset.lane), Number(cell.dataset.slot));
    if (!source) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, source, active: false };
    timeline.setPointerCapture(event.pointerId);
  });
  timeline.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId || (!drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 7)) return;
    drag.active = true;
    drag.over?.classList.remove('seq-drop-target');
    drag.over = cellAtPoint(event);
    drag.over?.classList.add('seq-drop-target');
  });
  function finishDrag(event) {
    if (drag?.id !== event.pointerId) return;
    const { source, active, over, x, y } = drag;
    drag = undefined;
    over?.classList.remove('seq-drop-target');
    if (event.type !== 'pointerup') return;
    const destination = cellAtPoint(event);
    if (!active) {
      // Pointer capture routes the synthetic click to the grid, so handle the tap here.
      if (destination && Math.hypot(event.clientX - x, event.clientY - y) < 7) {
        editSong(Number(destination.dataset.lane), Number(destination.dataset.slot));
      }
    } else if (destination) {
      placeMoved(source, Number(destination.dataset.lane), Number(destination.dataset.slot));
    }
    suppressClick = true;
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) timeline.addEventListener(type, finishDrag);
  timeline.addEventListener('sequence-zoom-cancel', () => {
    if (!drag) return;
    drag = undefined;
    timeline.querySelectorAll('.seq-drop-target').forEach((cell) => cell.classList.remove('seq-drop-target'));
  });
  timeline.addEventListener('sequence-zoom-end', renderSong);

  function placeMoved(source, lane, bar) {
    if (!moveSongBlock(project.song, source, lane, bar)) {
      announce('That block needs ' + source.length + ' free bar' + (source.length === 1 ? '.' : 's.'));
      return;
    }
    if (source.beats) {
      delete project.songCuts[source.lane + ':' + source.start];
      project.songCuts[lane + ':' + bar] = source.beats;
    }
    moveSource = resizeSource = undefined;
    onChange();
    renderSong();
  }

  function editSong(lane, bar) {
    const row = project.song[lane];
    if (songTool === 'move') {
      if (moveSource) placeMoved(moveSource, lane, bar);
      else if (row[bar] >= 0) {
        moveSource = blockAt(lane, bar);
        renderSong();
      } else announce('Choose a filled block first.');
      return;
    }
    if (songTool === 'resize') {
      resizeSource = blockAt(lane, bar);
      renderSong();
      return;
    }
    if (songTool === 'erase') {
      if (row[bar] < 0) return;
      const clip = blockAt(lane, bar);
      if (clip.beats) {
        row.fill(-1, clip.start, clip.start + clip.length);
        delete project.songCuts[lane + ':' + clip.start];
      } else row[bar] = -1;
    } else {
      const beats = patternBeatsForLane(project, paintPattern, lane);
      if (!beats) { announce('This pattern has no notes on that track.'); return; }
      const length = Math.ceil(beats / rhythmFor(project).pulses.length);
      if (bar + length > BARS || row.slice(bar, bar + length).some((value) => value !== -1)) {
        announce('Choose ' + length + ' consecutive empty bar' + (length === 1 ? '.' : 's.'));
        return;
      }
      row.fill(paintPattern, bar, bar + length);
      (project.songCuts ??= {})[lane + ':' + bar] = beats;
    }
    onChange();
    renderSong();
  }

  function resizeClip(clip, beats) {
    const perBar = rhythmFor(project).pulses.length;
    const max = Math.min(patternLength(project, clip.pattern), BARS - clip.start) * perBar;
    if (!Number.isInteger(beats) || beats < 1 || beats > max) return;
    const row = project.song[clip.lane];
    const next = Math.ceil(beats / perBar);
    if (next > clip.length && row.slice(clip.start + clip.length, clip.start + next).some((id) => id !== -1)) {
      announce('The next clip blocks that length.');
      return;
    }
    row.fill(-1, clip.start, clip.start + clip.length);
    row.fill(clip.pattern, clip.start, clip.start + next);
    (project.songCuts ??= {})[clip.lane + ':' + clip.start] = beats;
    resizeSource = { ...clip, beats, length: next };
    onChange();
    renderSong();
  }

  resizeForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (resizeSource) resizeClip(resizeSource, resizeBeats.valueAsNumber);
  });

  function renderSong() {
    const scenes = project.tools?.sceneSong ?? {};
    const sceneCount = Object.keys(scenes).length;
    $('scene-clear').hidden = !sceneCount;
    $('song-scenes-summary').textContent = sceneCount ? 'Scene take · ' + sceneCount + ' bars marked SC.' : '';
    resizeForm.hidden = !resizeSource;
    if (resizeSource) {
      const pulses = rhythmFor(project).pulses.length;
      resizeBeats.max = Math.min(patternLength(project, resizeSource.pattern), BARS - resizeSource.start) * pulses;
      resizeBeats.value = resizeSource.beats ?? resizeSource.length * pulses;
    }
    const fragment = document.createDocumentFragment();
    const focused = timeline.contains(document.activeElement) ? document.activeElement.dataset : {};
    const gutter = document.createElement('span');
    gutter.className = 'seq-corner seq-header-cell';
    gutter.style.gridArea = '1 / 1';
    gutter.textContent = 'Track / bar';
    fragment.append(gutter);
    for (let bar = 0; bar < BARS; bar++) {
      const mark = document.createElement('span');
      mark.className = 'step-index seq-header-cell' + (bar % 4 === 0 ? ' downbeat' : '');
      mark.textContent = String(bar + 1).padStart(2, '0');
      mark.style.gridArea = '1 / ' + (bar + 2);
      mark.dataset.bar = bar;
      if (scenes[bar]) {
        mark.classList.add('song-scene-bar');
        mark.title = 'Scene: ' + scenes[bar].name;
        mark.setAttribute('aria-label', 'Bar ' + (bar + 1) + ', scene ' + scenes[bar].name);
      }
      fragment.append(mark);
    }
    const bank = activeBank();
    LANES.slice(bank * 4, bank * 4 + 4).forEach((label, group) => {
      const lane = bank * 4 + group;
      const track = document.createElement('span');
      track.className = 'song-track seq-track';
      track.style.setProperty('--pad-color', color(group));
      track.style.gridArea = (group + 2) + ' / 1';
      track.textContent = label;
      fragment.append(track);
      for (let bar = 0; bar < BARS; bar++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.dataset.lane = lane;
        cell.dataset.slot = bar;
        cell.style.gridArea = (group + 2) + ' / ' + (bar + 2);
        const pattern = project.song[lane][bar];
        cell.className = 'song-clip seq-song-cell' + (pattern >= 0 ? ' populated' : '');
        cell.setAttribute('aria-label', label + ', bar ' + (bar + 1) + ', ' + (pattern < 0 ? 'empty' : 'pattern ' + PATTERNS[pattern]));
        if (pattern < 0) cell.textContent = '+';
        cell.addEventListener('click', (event) => {
          if (suppressClick && event.detail !== 0) { suppressClick = false; return; }
          editSong(lane, bar);
        });
        fragment.append(cell);
      }
      for (const clip of blocks(lane)) {
        const { start, length, pattern, beats } = clip;
        const block = document.createElement('span');
        block.className = 'seq-song-block';
        if (moveSource?.lane === lane && moveSource.start === start) block.classList.add('moving');
        block.style.gridRow = group + 2;
        block.style.gridColumn = (start + 2) + ' / span ' + length;
        block.style.setProperty('--clip-color', color(pattern));
        const label = document.createElement('span');
        label.textContent = PATTERNS[pattern];
        label.className = 'seq-pattern-label';
        block.append(label);
        if (!appendSongPreview(block, project, lane, start, length, pattern, beats) && !beats) continue;
        if (songTool === 'resize') {
          const handle = document.createElement('button');
          handle.type = 'button';
          handle.className = 'song-resize-handle';
          handle.setAttribute('aria-label', 'Resize pattern ' + PATTERNS[pattern] + ' at bar ' + (start + 1));
          let origin;
          handle.addEventListener('pointerdown', (event) => {
            event.stopPropagation();
            origin = event.clientX;
            handle.setPointerCapture(event.pointerId);
          });
          handle.addEventListener('pointerup', (event) => {
            if (origin === undefined) return;
            const perBar = rhythmFor(project).pulses.length;
            const barWidth = timeline.querySelector('[data-lane][data-slot]').getBoundingClientRect().width;
            const delta = Math.round((event.clientX - origin) / barWidth * perBar);
            origin = undefined;
            if (delta) resizeClip(clip, (beats ?? length * perBar) + delta);
          });
          handle.addEventListener('click', () => { resizeSource = clip; renderSong(); });
          block.append(handle);
        }
        if (songTool !== 'resize') block.setAttribute('aria-hidden', 'true');
        fragment.append(block);
      }
    });
    timeline.replaceChildren(fragment);
    timeline.dataset.tool = songTool;
    if (focused.lane) timeline.querySelector('[data-lane="' + focused.lane + '"][data-slot="' + focused.slot + '"]')?.focus({ preventScroll: true });
    songHint();
    paintSongCursor();
  }

  function paintSongCursor() {
    songCursor?.classList.remove('current');
    songCursor = timeline.querySelector('[data-bar="' + songBar + '"]');
    songCursor?.classList.add('current');
    if ($('seq-follow').checked && !$('sequence-page').hidden) revealCell($('song-scroll'), songCursor);
  }

  $('song-jump').replaceChildren(...Array.from({ length: BARS / 8 }, (_, i) => new Option(i * 8 + 1)));
  timeline.style.setProperty('--step-count', BARS);
  $('song-jump').addEventListener('change', (event) => {
    const ruler = timeline.querySelector('[data-bar="' + (Number(event.target.value) - 1) + '"]');
    const first = timeline.querySelector('[data-bar="0"]');
    if (ruler && first) $('song-scroll').scrollLeft = ruler.offsetLeft - first.offsetLeft;
  });

  function pianoContext() {
    return { pattern: project.active, pad: selectedPad(), bar: editBar(), octave: Number($('piano-octave').value) };
  }

  function noteAt({ pattern, pad, bar }, key, tick) {
    const notes = notesAt(project, pattern, tick, bar);
    const index = notes.findIndex((note) => !note.sliceRoll && note.pad === pad && note.key === key);
    return { notes, index, entry: notes[index] };
  }

  function noteUnder(entries, tick, end) {
    for (let i = entries.length - 1; i >= 0; i--) {
      const event = entries[i];
      if (event.tick < end && event.tick + noteTicks(event.entry) > tick) return event;
    }
  }

  function selectNote(context, key, note) {
    selectedNote = { ...context, key, tick: note.tick };
    const rhythm = rhythmFor(project);
    $('piano-start-step').value = Math.floor(note.tick / rhythm.division) + 1;
    const length = noteTicks(note.entry) / rhythm.division;
    const select = $('piano-length');
    select.querySelector('[data-exact]')?.remove();
    if (![...select.options].some((option) => option.value === String(length))) {
      const exact = new Option(length.toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + ' steps', length);
      exact.dataset.exact = 'true';
      select.append(exact);
    }
    select.value = length;
    $('piano-velocity').value = note.entry.velocity;
  }

  function showNoteSelection(context) {
    if (selectedNote && Object.keys(context).some((key) => context[key] !== selectedNote[key])) selectedNote = undefined;
    const note = selectedNote && noteAt(context, selectedNote.key, selectedNote.tick).entry;
    $('piano-start-step').max = rhythmFor(project).steps.length;
    $('piano-start-step').disabled = $('piano-apply').disabled = $('piano-card').disabled = !note;
    $('piano-snap').disabled = !note || (!note.delay && selectedNote.tick % rhythmFor(project).division === 0);
    $('piano-selection').value = note ? noteLabel(note.key) + ' · velocity ' + note.velocity :
      pianoTool === 'erase' ? 'Tap any part of a note to erase it.' :
      pianoTool === 'select' ? 'Tap a note to edit it. Drag to move, or drag its right edge to resize.' : 'Tap an empty step to add a note, or tap a note to remove it.';
  }

  function setNote(context, key, tick) {
    const { entry, index, notes } = noteAt(context, key, tick);
    const rhythm = rhythmFor(project);
    const length = $('piano-length').value;
    const ticks = Math.min(rhythm.ticks - tick, length === 'bar' ? rhythm.ticks : Math.max(1, Math.round(Number(length) * rhythm.division)));
    const velocity = clamp(Number($('piano-velocity').value) || 85, 1, 100);
    const note = { ...entry, pad: context.pad, key, ticks, velocity };
    if (index === -1) notes.push(note);
    else notes[index] = note;
    selectedNote = { ...context, key, tick };
    listen(note);
    onChange();
  }

  function changePianoNote(from, key, tick, length, velocity, resize, snap = false) {
    const old = noteAt(from, from.key, from.tick);
    if (!old.entry) return;
    const target = noteAt(from, key, tick);
    if (target.entry && target.entry !== old.entry) {
      announce('There is already a note at that pitch and step.');
      return;
    }
    const ticks = clamp(length, 1, (patternLength(project, from.pattern) - from.bar) * rhythmFor(project).ticks - tick);
    const note = { ...old.entry, key, ticks, velocity };
    if (snap || tick !== from.tick) delete note.delay;
    if (resize || ticks !== noteTicks(old.entry)) delete note.oneShot;
    if (target.entry === old.entry) old.notes[old.index] = note;
    else {
      old.notes.splice(old.index, 1);
      target.notes.push(note);
    }
    selectNote(from, key, { entry: note, tick });
    onChange();
  }

  const pianoCellAt = (event) => document.elementFromPoint(event.clientX, event.clientY)?.closest('#piano-grid [data-note-cell]');

  function pianoDragTarget(event, drag) {
    const { source, rhythm, resize, length, stepWidth, x, left, cellTick } = drag;
    if (resize) return { key: source.key, tick: source.tick, length: clamp(
      length + Math.round((event.clientX - x + left - piano.getBoundingClientRect().left) / stepWidth * rhythm.division),
      1, rhythm.ticks - source.tick) };
    const cell = pianoCellAt(event);
    if (!cell || Number(cell.dataset.bar) !== source.bar) return;
    const key = Number(cell.dataset.noteKey);
    const destination = rhythm.steps[Number(cell.dataset.pianoStep)].tick;
    const tick = destination === cellTick ? source.tick : rhythm.steps[clamp(
      Math.floor(source.tick / rhythm.division) + (destination - cellTick) / rhythm.division,
      0, rhythm.steps.length - 1)].tick;
    return { key, tick, length: Math.min(length, rhythm.ticks - tick) };
  }

  piano.addEventListener('pointermove', (event) => {
    const drag = pianoDrag;
    if (drag?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 5) drag.moved = true;
    if (!drag.moved) return;
    const target = pianoDragTarget(event, drag);
    for (const cell of piano.querySelectorAll('[data-note-cell]')) {
      const tick = drag.rhythm.steps[Number(cell.dataset.pianoStep)].tick;
      cell.classList.toggle('piano-drag-ghost', Boolean(target && Number(cell.dataset.noteKey) === target.key &&
        Number(cell.dataset.bar) === drag.source.bar && tick < target.tick + target.length && tick + drag.rhythm.division > target.tick));
    }
    if (target) $('piano-selection').value = noteLabel(target.key) + ' · Step ' +
      (Math.floor(target.tick / drag.rhythm.division) + 1) + ' · ' + target.length + ' ticks';
  });

  function finishPianoDrag(event) {
    const drag = pianoDrag;
    if (drag?.id !== event.pointerId) return;
    pianoDrag = undefined;
    if (piano.hasPointerCapture(event.pointerId)) piano.releasePointerCapture(event.pointerId);
    if (event.type === 'pointerup') {
      if (!drag.moved) selectNote(drag.source, drag.source.key, drag.event);
      else {
        const target = pianoDragTarget(event, drag);
        if (target) changePianoNote(drag.source, target.key, target.tick, target.length, drag.event.entry.velocity, drag.resize);
      }
      suppressPianoClick = true;
    }
    renderPiano();
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) piano.addEventListener(type, finishPianoDrag);
  piano.addEventListener('sequence-zoom-cancel', () => {
    if (!pianoDrag) return;
    pianoDrag = undefined;
    piano.querySelectorAll('.piano-drag-ghost').forEach((cell) => cell.classList.remove('piano-drag-ghost'));
  });
  piano.addEventListener('sequence-zoom-end', renderPiano);

  piano.addEventListener('sequence-bars-change', renderPiano);
  function renderPiano() {
    if (pianoDrag) return;
    const context = pianoContext();
    const rhythm = rhythmFor(project);
    const choices = $('piano-pad');
    choices.replaceChildren(...padSlots(activeBank()).map((index) => new Option(padLabel(index) + ' · ' + getName(index), index)));
    choices.value = context.pad;
    showNoteSelection(context);
    const focused = piano.contains(document.activeElement) ? document.activeElement.dataset : {};
    const content = document.createDocumentFragment();
    const view = $('piano-view');
    const { bars, columns } = viewStepWindow(project, context.pattern, context.bar, rhythm, view);
    const stepsByBar = new Map(bars.map((bar) => [bar, columns.filter((column) => column.bar === bar)]));
    appendBeatRuler(content, rhythm, 'Pitch', 'pianoStep', bars, columns.length);
    const recorded = visibleNotesByBar(project, context.pattern, bars, rhythm,
      (note) => note.pad === context.pad && !note.sliceRoll);
    for (let key = context.octave + 11; key >= context.octave; key--) {
      const keyButton = document.createElement('button');
      keyButton.type = 'button';
      keyButton.className = 'piano-key seq-track' + (noteLabel(key).includes('♯') ? ' black' : '');
      keyButton.textContent = noteLabel(key);
      keyButton.dataset.playKey = key;
      content.append(keyButton);
      for (const bar of bars) {
      const entries = recorded.get(bar).filter(({ note }) => note.key === key).map(({ note, ...position }) => ({ ...position, entry: note }));
      const map = rhythm.steps.map(({ tick }) => noteUnder(entries, tick, tick + rhythm.division));
      for (const { step, tick, group } of stepsByBar.get(bar)) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'step piano-note' + (group % 2 ? ' alt' : '');
        cell.dataset.noteCell = key + '-' + step;
        cell.dataset.noteKey = key;
        cell.dataset.pianoStep = step;
        cell.dataset.bar = bar;
        if (step === 0) cell.classList.add('seq-bar-start');
        const note = map[step];
        if (note) {
          const starts = map[step - 1] !== note;
          cell.classList.add('seq-note');
          if (starts && note.tick >= 0) cell.classList.add('seq-note-start');
          if (map[step + 1] !== note) cell.classList.add('seq-note-end');
          if (selectedNote?.key === key && selectedNote.bar === note.originBar && selectedNote.tick === note.originTick) cell.classList.add('seq-note-selected');
          appendNoteWave(cell, project, context.pad, note.entry, note.tick, tick, Math.min(tick + rhythm.division, rhythm.ticks), getSample, peaksFor);
          if (starts) {
            const label = document.createElement('span');
            label.className = 'seq-note-label';
            label.textContent = noteLabel(key);
            cell.append(label);
          }
          cell.style.setProperty('--note-velocity', note.entry.velocity + '%');
          if (pianoTool === 'select' && bar === context.bar && note.originBar === context.bar) {
            const tail = note.tick + noteTicks(note.entry);
            cell.classList.add('piano-draggable');
            if (tail <= tick + rhythm.division) {
              const grip = document.createElement('span');
              grip.className = 'piano-resize';
              grip.title = 'Drag to resize';
              grip.style.setProperty('--note-end', (tail - tick) / rhythm.division * 100 + '%');
              cell.append(grip);
            }
            cell.addEventListener('pointerdown', (event) => {
              if (pianoDrag || event.button !== 0) return;
              const width = cell.getBoundingClientRect().width;
              pianoDrag = { source: { ...context, key, tick: note.tick }, event: note, rhythm,
                cellTick: tick, length: noteTicks(note.entry), id: event.pointerId, x: event.clientX, y: event.clientY,
                left: piano.getBoundingClientRect().left, resize: event.target.classList.contains('piano-resize'),
                stepWidth: width + parseFloat(getComputedStyle(piano).columnGap) };
              piano.setPointerCapture(event.pointerId);
            });
          }
        }
        cell.setAttribute('aria-label', noteLabel(key) + ', bar ' + (bar + 1) + ', step ' + (step + 1) +
          (note ? ', velocity ' + note.entry.velocity : ''));
        cell.setAttribute('aria-pressed', Boolean(note));
        cell.addEventListener('pointerdown', () => { suppressPianoClick = false; });
        cell.addEventListener('click', (event) => {
          if (suppressPianoClick && event.detail !== 0) return;
          if (note && pianoTool === 'select') {
            const origin = { ...context, bar: note.originBar };
            selectNote(origin, key, { ...note, tick: note.originTick });
            if (note.originBar !== context.bar) { goToBar(note.originBar); return; }
          }
          else if (note && (pianoTool === 'draw' || pianoTool === 'erase')) {
            const { notes, index } = noteAt({ ...context, bar: note.originBar }, key, note.originTick);
            if (index >= 0) notes.splice(index, 1);
            if (selectedNote?.key === key && selectedNote.bar === note.originBar && selectedNote.tick === note.originTick) selectedNote = undefined;
            onChange();
          } else if (pianoTool === 'draw') setNote({ ...context, bar }, key, tick);
          else return;
          renderPiano();
        });
        content.append(cell);
      }
      }
    }
    piano.style.setProperty('--step-count', columns.length);
    piano.replaceChildren(content);
    if (focused.noteCell) piano.querySelector('[data-note-cell="' + focused.noteCell + '"][data-bar="' + focused.bar + '"]')?.focus({ preventScroll: true });
    if (focused.playKey) piano.querySelector('[data-play-key="' + focused.playKey + '"]')?.focus({ preventScroll: true });
    paintPianoCursor();
  }

  function paintPianoCursor() {
    pianoCursors.forEach((node) => node.classList.remove('current'));
    pianoCursors = pianoStep >= 0 ?
      [...piano.querySelectorAll('[data-bar="' + playingPatternBar + '"][data-piano-step="' + pianoStep + '"]')] : [];
    pianoCursors.forEach((node) => node.classList.add('current'));
    if ($('seq-follow').checked && !$('sequence-page').hidden) revealCell($('piano-scroll'), pianoCursors[0]);
  }

  function mark(bar, step, patternBar) {
    const barChanged = songBar !== bar;
    songBar = bar;
    pianoStep = step;
    playingPatternBar = patternBar;
    if (mode === 'piano') paintPianoCursor();
    if (mode === 'slices') slices.mark(step, patternBar);
    if (mode === 'song' && barChanged) paintSongCursor();
  }

  function render() {
    const { meter, division } = rhythmFor(project);
    const bank = String.fromCharCode(65 + activeBank());
    $('sequence-caption').textContent = mode === 'song' ? 'Bank ' + bank + ' · ' + meter + ' · ' + BARS + ' bars' :
      'Bank ' + bank + ' · Pattern ' + PATTERNS[project.active] + ' · ' + meter +
      (division === TRIPLET ? ' triplet' : ' straight') + ' · Bar ' + (editBar() + 1) + ' of ' + patternLength(project, project.active);
    if (mode === 'piano') renderPiano();
    if (mode === 'slices') slices.render();
    if (mode === 'song') renderSong();
  }

  tabs.forEach((tab) => tab.addEventListener('click', () => {
    const next = tab.dataset.mode;
    if (next === mode) return;
    pianoDrag = undefined;
    onMode(next, mode);
    mode = next;
    tabs.forEach((button) => button.setAttribute('aria-pressed', button.dataset.mode === mode));
    ['steps', 'piano', 'slices', 'song'].forEach((view) => { $(view + '-view').hidden = view !== mode; });
    $('seq-pattern-deck').hidden = mode === 'song';
    render();
  }));
  $('piano-pad').addEventListener('change', () => selectPad(Number($('piano-pad').value)));
  $('piano-octave').addEventListener('change', renderPiano);
  const pianoButtons = [...document.querySelectorAll('[data-piano-tool]')];
  pianoButtons.forEach((button) => button.addEventListener('click', () => {
    pianoTool = button.dataset.pianoTool;
    pianoButtons.forEach((item) => item.setAttribute('aria-pressed', item === button));
    renderPiano();
  }));
  $('piano-snap').addEventListener('click', () => {
    if (!selectedNote) return;
    const rhythm = rhythmFor(project);
    const current = noteAt(selectedNote, selectedNote.key, selectedNote.tick).entry;
    if (!current) return;
    const nearest = rhythm.steps.reduce((best, step) =>
      Math.abs(step.tick - selectedNote.tick) < Math.abs(best.tick - selectedNote.tick) ? step : best);
    changePianoNote(selectedNote, selectedNote.key, nearest.tick, noteTicks(current), current.velocity, false, true);
    renderPiano();
  });
  function openPianoCard(context, key, tick) {
    const { entry } = noteAt(context, key, tick);
    if (!entry) return false;
    editHit(context.pad, entry, (options) => {
      for (const field of ['chance', 'tune', 'pan', 'cutoff', 'sliceIndex', 'every', 'cycle']) delete entry[field];
      Object.assign(entry, options);
      renderPiano();
    }, (getSample(context.pad)?.loopSlices?.bounds.length ?? 1) - 1);
    return true;
  }
  $('piano-card').addEventListener('click', () => {
    if (selectedNote) openPianoCard(selectedNote, selectedNote.key, selectedNote.tick);
  });
  bindHitCard(piano, 'button.seq-note', (cell) => {
    const context = { ...pianoContext(), bar: Number(cell.dataset.bar) };
    const key = Number(cell.dataset.noteKey);
    const rhythm = rhythmFor(project);
    const tick = rhythm.steps[Number(cell.dataset.pianoStep)].tick;
    const match = visibleNotesByBar(project, context.pattern, [context.bar], rhythm,
      (note) => !note.sliceRoll && note.pad === context.pad && note.key === key).get(context.bar)
      .findLast((item) => item.tick < tick + rhythm.division && item.tick + noteTicks(item.note) > tick);
    return Boolean(match && openPianoCard({ ...context, bar: match.originBar }, key, match.originTick));
  });

  $('piano-apply').addEventListener('click', () => {
    if (!selectedNote || !$('piano-start-step').validity.valid || !$('piano-start-step').value) return;
    const rhythm = rhythmFor(project);
    const start = Number($('piano-start-step').value) - 1;
    const step = rhythm.steps[start];
    if (!step) return;
    // Keeping the displayed step preserves a note recorded on a different grid.
    const tick = Math.floor(selectedNote.tick / rhythm.division) === start ? selectedNote.tick : step.tick;
    const value = $('piano-length').value;
    const length = value === 'bar' ? rhythm.ticks - tick : Math.round(Number(value) * rhythm.division);
    const velocity = clamp(Number($('piano-velocity').value) || 85, 1, 100);
    const current = noteAt(selectedNote, selectedNote.key, selectedNote.tick).entry;
    if (current) changePianoNote(selectedNote, selectedNote.key, tick, length, velocity, length !== noteTicks(current));
    renderPiano();
  });
  return { render, mark, openSlices(group) {
    tabs.find((tab) => tab.dataset.mode === 'slices').click();
    slices.open(group);
  }, isSong: () => mode === 'song', clearNotes: (pattern) => {
    selectedNote = undefined;
    project.notes[pattern] = blankNotes();
    render();
  } };
}
