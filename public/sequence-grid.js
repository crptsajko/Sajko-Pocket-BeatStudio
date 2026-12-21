// Group by rhythm group, rather than assuming four steps between every pair of beats.
export function beatBands({ steps }) {
  const groups = [];
  for (const [index, { group }] of steps.entries()) {
    if (groups.at(-1)?.group === group) groups.at(-1).length++;
    else groups.push({ group, start: index, length: 1 });
  }
  return groups;
}

export function songBlocks(row, lengthOf) {
  const blocks = [];
  for (let start = 0; start < row.length;) {
    const pattern = row[start];
    if (pattern < 0) { start++; continue; }
    const limit = lengthOf(pattern);
    let length = 1;
    while (length < limit && row[start + length] === pattern) length++;
    blocks.push({ start, length, pattern });
    start += length;
  }
  return blocks;
}

// Mutate only after checking the entire destination. A move may overlap its own source.
export function moveSongBlock(song, source, lane, at) {
  const destination = song[lane];
  if (!destination || at < 0 || at + source.length > destination.length) return false;
  const end = source.start + source.length;
  for (let i = at; i < at + source.length; i++) {
    if (destination[i] !== -1 && !(source.lane === lane && i >= source.start && i < end)) return false;
  }
  song[source.lane].fill(-1, source.start, end);
  destination.fill(source.pattern, at, at + source.length);
  return true;
}

export function barsInView(project, pattern, start, requested) {
  return Array.from({ length: Math.max(1, Math.min(requested, (project.patternLengths?.[pattern] ?? 1) - start)) },
    (_, index) => start + index);
}

export function viewStepRange(start, rhythm, view) {
  const bars = Number(view.querySelector('[data-view-bars]').value);
  const beats = Number(view.querySelector('[data-view-beats]').value);
  const take = Number(view.dataset.takeThrough || 0) - start * rhythm.pulses.length;
  const requested = beats || bars * rhythm.pulses.length;
  return { bars, beats: take > requested ? take : beats };
}

export function viewStepWindow(project, pattern, start, rhythm, view) {
  const { bars, beats } = viewStepRange(start, rhythm, view);
  return stepWindow(project, pattern, start, rhythm, bars, beats);
}

export function stepWindow(project, pattern, start, rhythm, barCount, beats) {
  const perBar = rhythm.pulses.length;
  const bars = barsInView(project, pattern, start, beats ? Math.ceil(beats / perBar) : barCount);
  const columns = bars.flatMap((bar, offset) => rhythm.steps.flatMap((cell, step) =>
    !beats || offset * perBar + cell.group < beats ? [{ ...cell, bar, step }] : []));
  return { bars, columns };
}

export function fillSteps(columns, preset) {
  return columns.filter(({ step, group, bar }, index) => {
    if (preset === 'alternate-bar') return step === 0 && (bar - columns[0].bar) % 2 === 0;
    const firstInBeat = step === 0 || columns[index - 1]?.group !== group;
    if (preset === 'beat') return firstInBeat;
    if (preset === 'backbeat') return firstInBeat && group % 2 === 1;
    return ['2', '4', '8'].includes(preset) && index % Number(preset) === 0;
  });
}

export function appendBeatRuler(fragment, rhythm, caption, stepData, bars = [0], limit = bars.length * rhythm.steps.length) {
  const corner = document.createElement('span');
  corner.className = 'seq-corner seq-header-cell';
  corner.textContent = caption;
  fragment.append(corner);
  for (const [offset, bar] of bars.entries()) for (const { group, start, length } of beatBands(rhythm)) {
    const index = offset * rhythm.steps.length + start;
    if (index >= limit) continue;
    const band = document.createElement('span');
    band.className = 'seq-beat seq-header-cell';
    band.dataset.loopBeat = bar * rhythm.pulses.length + group + 1;
    band.style.gridColumn = (index + 2) + ' / span ' + Math.min(length, limit - index);
    band.textContent = group === 0 ? 'Bar ' + (bar + 1) + ' · Beat 1' : 'Beat ' + (group + 1);
    fragment.append(band);
  }
  const spacer = document.createElement('span');
  spacer.className = 'seq-corner seq-step-corner seq-step-ruler';
  spacer.textContent = 'STEP';
  fragment.append(spacer);
  for (let index = 0; index < limit; index++) {
    const bar = bars[Math.floor(index / rhythm.steps.length)];
    const step = index % rhythm.steps.length;
    const number = document.createElement('span');
    number.className = 'step-index seq-step-ruler' + (rhythm.steps[step].group % 2 ? ' alt' : '');
    number.dataset[stepData] = step;
    number.dataset.bar = bar;
    number.textContent = String(step + 1).padStart(2, '0');
    fragment.append(number);
  }
}

export function revealCell(scroller, cell) {
  if (!cell) return;
  const gutter = scroller.querySelector('.seq-corner')?.offsetWidth ?? 0;
  const viewport = scroller.getBoundingClientRect();
  const rect = cell.getBoundingClientRect();
  if (rect.left < viewport.left + gutter) scroller.scrollLeft -= viewport.left + gutter - rect.left;
  else if (rect.right > viewport.right) scroller.scrollLeft += rect.right - viewport.right;
}

export function bindGridArrows(grid, rowKey, colKey) {
  grid.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) ||
        event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    const selector = 'button[data-' + rowKey + '][data-' + colKey + ']';
    const cell = event.target.closest(selector);
    if (!cell) return;
    const cells = [...grid.querySelectorAll(selector)];
    const row = cell.getAttribute('data-' + rowKey);
    const col = cell.getAttribute('data-' + colKey);
    const horizontal = ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key);
    const line = cells.filter((button) => horizontal ? button.getAttribute('data-' + rowKey) === row :
      button.getAttribute('data-' + colKey) === col && button.dataset.bar === cell.dataset.bar);
    const offset = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? line.length - 1 : line.indexOf(cell) + offset;
    event.preventDefault();
    const next = line[index];
    if (next) {
      next.focus();
      revealCell(grid.parentElement, next);
    }
  });
}
