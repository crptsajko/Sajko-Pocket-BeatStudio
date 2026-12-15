import { rhythmFor, noteTicks } from './rhythm.js';
import { padSlots, padLabel } from './banks.js';
import { BARS, LANES, blankNotes, notesAt, patternLength } from './song.js';
import { clamp, PATTERNS } from './audio.js?v=0.11.0';

const KEYS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const labels = Array.from({ length: 4 }, (_, index) => 'var(--pad-' + (index + 1) + ')');
const patternColors = ['#d7a05c', '#83b7a0', '#8e9bc5', '#c994a7'];
const noteLabel = (note) => KEYS[note % 12] + (Math.floor(note / 12) - 1);

export function connectArranger({ project, getName, selectedPad, activeBank, selectPad, onChange, onMode, listen, editBar, announce }) {
  const $ = (id) => document.getElementById(id);
  const tabs = [...document.querySelectorAll('[data-mode]')];
  let mode = 'steps';
  let erase = false;
  let pointer = -1;
  let lastMarked = null;
  let pianoMark = null;
  let paintPattern = 0;
  let moveSource = null;
  const songPalette = $('song-palette');
  for (const [index, label] of [...PATTERNS, 'Erase', 'Move'].entries()) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'secondary';
    node.textContent = label;
    node.setAttribute('aria-label', index === 4 ? 'Erase a song bar' : index === 5 ? 'Move a song block' : 'Place pattern ' + label);
    node.setAttribute('aria-pressed', index === 0);
    node.addEventListener('click', () => {
      paintPattern = index >= 4 ? 3 - index : index;
      moveSource = null;
      [...songPalette.children].forEach((item, i) => item.setAttribute('aria-pressed', i === index));
    });
    songPalette.append(node);
  }
  function render() {
    const rhythm = rhythmFor(project);
    $('sequence-caption').textContent = mode === 'song' ? rhythm.meter + ' · 4 tracks per bank · 32 bars' :
      rhythm.meter + ' · bar ' + (editBar() + 1) + ' / ' + patternLength(project, project.active);
    if (mode === 'piano') renderPiano();
    else if (mode === 'song') renderSong();
  }
  function mark(bar, step, patternBar = 0) {
    if (mode === 'piano') {
      pianoMark?.classList.remove('current');
      pianoMark = patternBar === editBar() ? $('piano-grid').querySelector('[data-piano-step="' + step + '"]') : null;
      pianoMark?.classList.add('current');
    }
    if (mode !== 'song' || pointer === bar) return;
    pointer = bar;
    lastMarked?.classList.remove('current');
    lastMarked = $('song-grid').querySelector('[data-bar="' + bar + '"]');
    lastMarked?.classList.add('current');
  }
  function renderSong() {
    const grid = $('song-grid');
    const fragment = document.createDocumentFragment();
    const corner = document.createElement('span');
    corner.className = 'song-track';
    corner.textContent = 'TRACK / BAR';
    fragment.append(corner);
    for (let bar = 0; bar < BARS; bar++) {
      const mark = document.createElement('span');
      mark.className = 'step-index' + (bar === pointer ? ' current' : '');
      mark.textContent = String(bar + 1).padStart(2, '0');
      mark.dataset.bar = bar;
      fragment.append(mark);
    }
    const bank = activeBank();
    LANES.slice(bank * 4, bank * 4 + 4).forEach((label, group) => {
      const lane = bank * 4 + group;
      const track = document.createElement('span');
      track.className = 'song-track';
      track.style.borderLeft = '4px solid ' + labels[group];
      track.textContent = label;
      fragment.append(track);
      let block;
      for (let bar = 0; bar < BARS; bar++) {
        const clip = document.createElement('button');
        clip.type = 'button';
        clip.className = 'song-clip';
        const row = project.song[lane];
        const current = row[bar];
        if (current < 0) block = undefined;
        else if (!block || bar >= block.start + block.length) {
          const size = patternLength(project, current);
          let length = 1;
          while (length < size && row[bar + length] === current) length++;
          block = { lane, start: bar, length, pattern: current };
        }
        const cellBlock = block;
        clip.style.setProperty('--clip-color', current < 0 ? labels[group] : patternColors[current]);
        clip.setAttribute('aria-label', label + ', bar ' + (bar + 1) + ', ' + (current < 0 ? 'empty' : 'pattern ' + PATTERNS[current]));
        clip.textContent = !cellBlock ? '+' : cellBlock.start === bar ? PATTERNS[current] : '·';
        clip.classList.toggle('block-continues', Boolean(cellBlock && bar < cellBlock.start + cellBlock.length - 1));
        clip.classList.toggle('block-continuation', Boolean(cellBlock && bar > cellBlock.start));
        clip.classList.toggle('populated', current >= 0);
        clip.classList.toggle('moving', Boolean(moveSource && moveSource.lane === lane && bar >= moveSource.start && bar < moveSource.start + moveSource.length));
        clip.addEventListener('click', () => {
          if (paintPattern === -2) {
            if (!moveSource) {
              if (current < 0) { announce('Choose a block to move.'); return; }
              moveSource = cellBlock;
              announce('Tap an empty destination for pattern ' + PATTERNS[current] + '.');
            } else {
              const source = moveSource;
              const destination = project.song[lane];
              if (bar + source.length > BARS || destination.slice(bar, bar + source.length).some((value, i) =>
                value !== -1 && !(lane === source.lane && bar + i >= source.start && bar + i < source.start + source.length))) {
                announce('Choose a destination with enough empty bars.');
                return;
              }
              project.song[source.lane].fill(-1, source.start, source.start + source.length);
              destination.fill(source.pattern, bar, bar + source.length);
              moveSource = null;
              onChange();
            }
          } else if (paintPattern < 0) project.song[lane][bar] = -1;
          else {
            const length = patternLength(project, paintPattern);
            if (bar + length > BARS || project.song[lane].slice(bar, bar + length).some((value) => value !== -1)) {
              announce('Not enough empty bars. Erase a bar first or choose another position.');
              return;
            }
            project.song[lane].fill(paintPattern, bar, bar + length);
          }
          if (paintPattern !== -2) onChange();
          renderSong();
        });
        fragment.append(clip);
      }
    });
    grid.replaceChildren(fragment);
    lastMarked = grid.querySelector('.current');
  }
  function renderPiano() {
    const pad = selectedPad();
    const octave = Number($('piano-octave').value);
    const rhythm = rhythmFor(project);
    const pattern = project.active;
    const choices = $('piano-pad');
    choices.replaceChildren(...padSlots(activeBank()).map((index) => new Option(padLabel(index) + ' · ' + getName(index), index)));
    choices.value = pad;
    const content = document.createDocumentFragment();
    content.append(document.createElement('span'));
    for (let i = 0; i < rhythm.steps.length; i++) {
      const beat = document.createElement('span');
      beat.className = 'step-index' + (rhythm.steps[i].beat ? ' beat' : '');
      beat.textContent = String(i + 1).padStart(2, '0');
      beat.dataset.pianoStep = i;
      content.append(beat);
    }
    for (let key = octave + 11; key >= octave; key--) {
      const keyButton = document.createElement('button');
      keyButton.type = 'button';
      keyButton.className = 'piano-key' + (noteLabel(key).includes('♯') ? ' black' : '');
      keyButton.textContent = noteLabel(key);
      keyButton.addEventListener('click', () => listen({ pad, key, velocity: 85, length: 4 }));
      content.append(keyButton);
      for (let step = 0; step < rhythm.steps.length; step++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'step piano-note';
        cell.dataset.noteCell = key + '-' + step;
        cell.dataset.noteKey = key;
        cell.dataset.noteStep = step;
        cell.setAttribute('aria-label', noteLabel(key) + ' step ' + (step + 1));
        paintCell(cell, rhythm, pattern, pad, key, step);
        cell.addEventListener('click', () => {
          const tick = rhythm.steps[step].tick;
          const notes = notesAt(project, pattern, tick, editBar());
          const index = notes.findIndex((note) => note.pad === pad && note.key === key);
          if (erase && index === -1) return;
          if (erase) notes.splice(index, 1);
          else {
            const length = $('piano-length').value;
            const ticks = Math.min(rhythm.ticks - tick, length === 'bar' ? rhythm.ticks : Number(length) * rhythm.division);
            const velocity = clamp(Number($('piano-velocity').value) || 85, 1, 100);
            const entry = { pad, key, velocity, ticks };
            if (index === -1) notes.push(entry);
            else notes[index] = entry;
            listen(entry);
          }
          onChange();
          $('piano-grid').querySelectorAll('[data-note-key="' + key + '"]').forEach((node) =>
            paintCell(node, rhythm, pattern, pad, key, Number(node.dataset.noteStep)));
        });
        content.append(cell);
      }
    }
    const grid = $('piano-grid');
    grid.style.setProperty('--step-count', rhythm.steps.length);
    grid.style.minWidth = (53 + rhythm.steps.length * 33) + 'px';
    grid.replaceChildren(content);
  }
  function paintCell(cell, rhythm, pattern, pad, key, step) {
    const tick = rhythm.steps[step].tick;
    const note = notesAt(project, pattern, tick, editBar()).find((entry) => entry.pad === pad && entry.key === key);
    let tail = false;
    if (!note) for (const event of rhythm.events) {
      if (event.tick >= tick || tail) break;
      tail = notesAt(project, pattern, event.tick, editBar())
        .some((entry) => entry.pad === pad && entry.key === key && event.tick + noteTicks(entry) > tick);
    }
    cell.classList.toggle('tail', tail);
    cell.setAttribute('aria-pressed', Boolean(note));
    cell.textContent = note ? Number((noteTicks(note) / rhythm.division).toFixed(1)) + '×' : '';
  }
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    const next = tab.dataset.mode;
    if (next === mode) return;
    onMode(next, mode);
    mode = next;
    pointer = -1;
    tabs.forEach((button) => button.setAttribute('aria-pressed', button.dataset.mode === mode));
    ['steps', 'piano', 'song'].forEach((view) => { $(view + '-view').hidden = view !== mode; });
    $('clear').hidden = mode === 'song';
    $('patterns').hidden = mode === 'song';
    $('copy-pattern').hidden = mode === 'song';
    $('pattern-bar-controls').hidden = mode === 'song';
    render();
  }));
  $('piano-pad').addEventListener('change', () => selectPad(Number($('piano-pad').value)));
  $('piano-octave').addEventListener('change', renderPiano);
  $('piano-erase').addEventListener('click', () => {
    erase = !erase;
    $('piano-erase').setAttribute('aria-pressed', erase);
  });
  return { render, mark, isSong: () => mode === 'song', clearNotes: (pattern) => { project.notes[pattern] = blankNotes(); render(); } };
}
