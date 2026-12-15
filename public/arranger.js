import { rhythmFor, noteTicks } from './rhythm.js';
import { padSlots, padLabel } from './banks.js';
import { BARS, LANES, blankNotes, notesAt } from './song.js';
import { clamp, PATTERNS } from './audio.js?v=0.11.0';

const KEYS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const labels = Array.from({ length: 4 }, (_, index) => 'var(--pad-' + (index + 1) + ')');
const noteLabel = (note) => KEYS[note % 12] + (Math.floor(note / 12) - 1);

export function connectArranger({ project, getName, selectedPad, activeBank, selectPad, onChange, onMode, listen }) {
  const $ = (id) => document.getElementById(id);
  const tabs = [...document.querySelectorAll('[data-mode]')];
  let mode = 'steps';
  let erase = false;
  let pointer = -1;
  let lastMarked = null;
  let pianoMark = null;
  function render() {
    const rhythm = rhythmFor(project);
    $('sequence-caption').textContent = mode === 'song' ? rhythm.meter + ' · 4 tracks per bank · 8 bars' :
      rhythm.meter + ' · ' + rhythm.steps.length + ' steps' + (mode === 'piano' ? ' · Chromatic notes' : ' · 1 bar');
    if (mode === 'piano') renderPiano();
    else if (mode === 'song') renderSong();
  }
  function mark(bar, step) {
    if (mode === 'piano') {
      pianoMark?.classList.remove('current');
      pianoMark = $('piano-grid').querySelector('[data-piano-step="' + step + '"]');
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
      track.style.color = labels[group];
      track.textContent = label;
      fragment.append(track);
      for (let bar = 0; bar < BARS; bar++) {
        const clip = document.createElement('select');
        clip.className = 'song-clip';
        clip.style.setProperty('--clip-color', labels[group]);
        clip.setAttribute('aria-label', label + ', bar ' + (bar + 1));
        clip.add(new Option('—', -1));
        PATTERNS.forEach((letter, index) => clip.add(new Option('Pattern ' + letter, index)));
        clip.value = project.song[lane][bar];
        clip.classList.toggle('populated', Number(clip.value) >= 0);
        clip.addEventListener('change', () => {
          project.song[lane][bar] = Number(clip.value);
          clip.classList.toggle('populated', Number(clip.value) >= 0);
          onChange();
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
          const notes = notesAt(project, pattern, tick);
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
    const note = notesAt(project, pattern, tick).find((entry) => entry.pad === pad && entry.key === key);
    let tail = false;
    if (!note) for (const event of rhythm.events) {
      if (event.tick >= tick || tail) break;
      tail = notesAt(project, pattern, event.tick)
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
