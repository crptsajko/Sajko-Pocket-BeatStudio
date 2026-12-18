import { rhythmFor, noteTicks, TRIPLET } from './rhythm.js';
import { connectSliceRoll } from './slice-roll.js?v=groove.1';
import { padSlots, padLabel } from './banks.js';
import { BARS, LANES, blankNotes, notesAt, patternLength } from './song.js?v=groove.1';
import { clamp, PATTERNS } from './audio.js?v=groove.1';
import { appendBeatRuler, bindGridArrows, moveSongBlock, revealCell, songBlocks } from './sequence-grid.js';

const KEYS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const color = (index) => 'var(--pad-' + (index + 1) + ')';
const noteLabel = (note) => KEYS[note % 12] + (Math.floor(note / 12) - 1);

export function connectArranger({ project, getName, hasSound, selectedPad, activeBank, selectPad, onChange, onMode, listen, editBar, announce, openSliceSource }) {
  const $ = (id) => document.getElementById(id);
  const tabs = [...document.querySelectorAll('[data-mode]')];
  const timeline = $('song-grid');
  const piano = $('piano-grid');
  const palette = $('song-palette');
  const slices = connectSliceRoll({ project, getName, hasSound, activeBank, editBar, listen, onChange, openSource: openSliceSource });
  bindGridArrows(piano, 'note-key', 'piano-step');
  bindGridArrows(timeline, 'lane', 'slot');
  let mode = 'steps';
  let pianoTool = 'draw';
  let selectedNote;
  let songBar = -1;
  let pianoStep = -1;
  let playingPatternBar = -1;
  let songCursor;
  let pianoCursors = [];
  let songTool = 'place';
  let paintPattern = 0;
  let moveSource;
  let drag;
  let suppressClick = false;

  function songHint() {
    $('song-hint').textContent = songTool === 'erase' ? 'Tap a filled cell to erase one bar.' :
      songTool === 'move' ? (moveSource ? 'Now tap a destination.' : 'Drag a block, or tap it and then tap a destination.') :
      'Tap an empty bar to place pattern ' + PATTERNS[paintPattern] + '. Play and export use Song.';
  }

  const tools = [...PATTERNS.map((name, index) => ({ label: name, tool: 'place', index, aria: 'Place pattern ' + name })),
    { label: 'Move', tool: 'move', aria: 'Move a song block' }, { label: 'Erase bar', tool: 'erase', aria: 'Erase a song bar' }];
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
      moveSource = undefined;
      paletteButtons.forEach((item) => item.setAttribute('aria-pressed', item === node));
      renderSong();
    });
    palette.append(node);
    return node;
  });

  function blocks(lane) {
    return songBlocks(project.song[lane], (pattern) => patternLength(project, pattern));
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

  function placeMoved(source, lane, bar) {
    if (!moveSongBlock(project.song, source, lane, bar)) {
      announce('That block needs ' + source.length + ' free bar' + (source.length === 1 ? '.' : 's.'));
      return;
    }
    moveSource = undefined;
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
    if (songTool === 'erase') {
      if (row[bar] < 0) return;
      row[bar] = -1;
    } else {
      const length = patternLength(project, paintPattern);
      if (bar + length > BARS || row.slice(bar, bar + length).some((value) => value !== -1)) {
        announce('Choose ' + length + ' consecutive empty bar' + (length === 1 ? '.' : 's.'));
        return;
      }
      row.fill(paintPattern, bar, bar + length);
    }
    onChange();
    renderSong();
  }

  function renderSong() {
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
      for (const { start, length, pattern } of blocks(lane)) {
        const block = document.createElement('span');
        block.className = 'seq-song-block';
        if (moveSource?.lane === lane && moveSource.start === start) block.classList.add('moving');
        block.style.gridRow = group + 2;
        block.style.gridColumn = (start + 2) + ' / span ' + length;
        block.style.setProperty('--clip-color', color(pattern));
        block.textContent = PATTERNS[pattern];
        block.setAttribute('aria-hidden', 'true');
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

  function rowAt(context, key, rhythm) {
    const entries = [];
    for (const { tick } of rhythm.events) {
      const { entry } = noteAt(context, key, tick);
      if (entry) entries.push({ entry, tick });
    }
    return entries;
  }

  function noteUnder(entries, tick) {
    for (let i = entries.length - 1; i >= 0; i--) {
      const event = entries[i];
      if (event.tick === tick || (event.tick < tick && event.tick + noteTicks(event.entry) > tick)) return event;
    }
  }

  function selectNote(context, key, note) {
    selectedNote = { ...context, key, tick: note.tick };
    const length = noteTicks(note.entry) / rhythmFor(project).division;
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
    $('piano-apply').disabled = !note;
    $('piano-selection').value = note ? noteLabel(note.key) + ' · velocity ' + note.velocity :
      pianoTool === 'erase' ? 'Tap any part of a note to erase it.' :
      pianoTool === 'select' ? 'Tap a note to edit its length or velocity.' : 'Tap a step to draw a note.';
  }

  function setNote(context, key, tick, changeOnly = false) {
    const { entry, index, notes } = noteAt(context, key, tick);
    if (changeOnly && !entry) return;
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

  function renderPiano() {
    const context = pianoContext();
    const rhythm = rhythmFor(project);
    const choices = $('piano-pad');
    choices.replaceChildren(...padSlots(activeBank()).map((index) => new Option(padLabel(index) + ' · ' + getName(index), index)));
    choices.value = context.pad;
    showNoteSelection(context);
    const focused = piano.contains(document.activeElement) ? document.activeElement.dataset.noteCell : undefined;
    const content = document.createDocumentFragment();
    appendBeatRuler(content, rhythm, 'Pitch', 'pianoStep');
    for (let key = context.octave + 11; key >= context.octave; key--) {
      const keyButton = document.createElement('button');
      keyButton.type = 'button';
      keyButton.className = 'piano-key seq-track' + (noteLabel(key).includes('♯') ? ' black' : '');
      keyButton.textContent = noteLabel(key);
      keyButton.addEventListener('click', () => listen({ pad: context.pad, key, velocity: 85, length: 4 }));
      content.append(keyButton);
      const entries = rowAt(context, key, rhythm);
      const map = rhythm.steps.map(({ tick }) => noteUnder(entries, tick));
      for (const [step, { tick, group }] of rhythm.steps.entries()) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'step piano-note' + (group % 2 ? ' alt' : '');
        cell.dataset.noteCell = key + '-' + step;
        cell.dataset.noteKey = key;
        cell.dataset.pianoStep = step;
        const note = map[step];
        if (note) {
          const starts = map[step - 1] !== note;
          cell.classList.add('seq-note');
          if (starts) cell.classList.add('seq-note-start');
          if (map[step + 1] !== note) cell.classList.add('seq-note-end');
          if (selectedNote?.key === key && selectedNote.tick === note.tick) cell.classList.add('seq-note-selected');
          if (starts) cell.textContent = noteLabel(key);
          cell.style.setProperty('--note-velocity', note.entry.velocity + '%');
        }
        cell.setAttribute('aria-label', noteLabel(key) + ', step ' + (step + 1) +
          (note ? ', velocity ' + note.entry.velocity : ''));
        cell.setAttribute('aria-pressed', Boolean(note));
        cell.addEventListener('click', () => {
          if (pianoTool === 'draw') setNote(context, key, tick);
          else if (note && pianoTool === 'select') selectNote(context, key, note);
          else if (note && pianoTool === 'erase') {
            const { notes, index } = noteAt(context, key, note.tick);
            if (index >= 0) notes.splice(index, 1);
            if (selectedNote?.key === key && selectedNote.tick === note.tick) selectedNote = undefined;
            onChange();
          } else return;
          renderPiano();
        });
        content.append(cell);
      }
    }
    piano.style.setProperty('--step-count', rhythm.steps.length);
    piano.replaceChildren(content);
    if (focused) piano.querySelector('[data-note-cell="' + focused + '"]')?.focus({ preventScroll: true });
    paintPianoCursor();
  }

  function paintPianoCursor() {
    pianoCursors.forEach((node) => node.classList.remove('current'));
    pianoCursors = playingPatternBar === editBar() && pianoStep >= 0 ?
      [...piano.querySelectorAll('[data-piano-step="' + pianoStep + '"]')] : [];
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
    $('sequence-caption').textContent = mode === 'song' ? 'Bank ' + bank + ' · ' + meter + ' · 32 bars' :
      'Bank ' + bank + ' · Pattern ' + PATTERNS[project.active] + ' · ' + meter +
      (division === TRIPLET ? ' triplet' : ' straight') + ' · Bar ' + (editBar() + 1) + ' of ' + patternLength(project, project.active);
    if (mode === 'piano') renderPiano();
    if (mode === 'slices') slices.render();
    if (mode === 'song') renderSong();
  }

  tabs.forEach((tab) => tab.addEventListener('click', () => {
    const next = tab.dataset.mode;
    if (next === mode) return;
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
    showNoteSelection(pianoContext());
  }));
  $('piano-apply').addEventListener('click', () => {
    if (!selectedNote) return;
    setNote(pianoContext(), selectedNote.key, selectedNote.tick, true);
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
