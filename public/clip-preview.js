import { duration, playbackBounds } from './audio.js?v=groove.1';
import { noteTicks, rhythmFor, tickTime, TICKS_PER_QUARTER } from './rhythm.js';
import { hitsAt, noteSettings, notesAt, songPatternBar } from './song.js?v=groove.1';
import { hitOffsets, stepGroove } from './step-groove.js';

function previewSvg(className, viewBox, pathData) {
  if (!pathData) return null;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', pathData);
  svg.append(path);
  return svg;
}

// Draw only this cell's segment. Stretching or looping the sample is reflected
// by the same playback bounds used by the audio engine, without rendering audio.
export function waveformSegment(peaks, sampleSeconds, settings, bounds, from, to) {
  if (to <= from || !(sampleSeconds > 0) || !(bounds.cycle > 0) || !peaks.length) return '';
  const base = settings.reverse ? settings.end : settings.start;
  const bin = (time) => (base + (settings.reverse ? -1 : 1) * time / sampleSeconds) * peaks.length;
  const maxBetween = (a, b) => {
    const start = Math.max(0, Math.floor(Math.min(bin(a), bin(b))));
    const end = Math.min(peaks.length - 1, Math.ceil(Math.max(bin(a), bin(b))) - 1);
    let max = 0;
    for (let i = start; i <= end; i++) max = Math.max(max, peaks[i]);
    return max;
  };
  let path = '';
  for (let x = 0; x < 24; x++) {
    const first = from + (to - from) * x / 24;
    if (first >= bounds.seconds) break;
    const last = Math.min(bounds.seconds, from + (to - from) * (x + 1) / 24);
    const phase = (first * bounds.speed) % bounds.cycle;
    const span = (last - first) * bounds.speed;
    const end = Math.min(bounds.cycle, phase + span);
    const wrap = bounds.looping && span > bounds.cycle - phase;
    const amplitude = Math.min(1, Math.max(maxBetween(phase, end),
      wrap ? maxBetween(0, Math.min(bounds.cycle, span - (bounds.cycle - phase))) : 0));
    const h = Math.max(.4, amplitude * 13);
    path += 'M' + (x + .5) + ' ' + (16 - h).toFixed(1) + 'V' + (16 + h).toFixed(1);
  }
  return path;
}

export function appendNoteWave(cell, project, pad, note, start, from, to, getSample, peaksFor) {
  const sample = getSample(pad);
  if (!sample || !peaksFor) return;
  const settings = noteSettings({ ...project.settings[pad], bpm: project.bpm }, note, project.bpm);
  const bounds = playbackBounds(sample, settings);
  const onset = tickTime(start, project.bpm, project.swing) + hitOffsets(project, start, undefined, note)[0];
  const cellStart = tickTime(from, project.bpm, project.swing);
  const cellEnd = tickTime(to, project.bpm, project.swing);
  const end = Math.min(cellEnd, tickTime(start + noteTicks(note), project.bpm, project.swing));
  const visibleStart = Math.max(cellStart, onset);
  if (!(bounds.cycle > 0) || end <= visibleStart) return;
  const path = waveformSegment(peaksFor(sample), duration(sample), settings, bounds, visibleStart - onset, end - onset);
  const svg = previewSvg('seq-note-wave', '0 0 24 32', path);
  if (!svg) return;
  const span = cellEnd - cellStart;
  svg.style.insetInlineStart = ((visibleStart - cellStart) / span * 100) + '%';
  svg.style.width = ((end - visibleStart) / span * 100) + '%';
  cell.append(svg);
}

// Miniatures use the actual lane's pattern phase so an abbreviated Song block
// still represents the bars and pads that play, rather than always using bar one.
export function songPreviewPath(project, lane, start, length, pattern, trim = false) {
  const rhythm = rhythmFor(project);
  const firstPad = lane * 4;
  const marks = [];
  const secondsPerTick = 60 / (project.bpm * TICKS_PER_QUARTER);
  for (let bar = 0; bar < length; bar++) {
    const part = songPatternBar(project, lane, start + bar);
    for (const { tick } of rhythm.events) {
      const swung = tickTime(tick, project.bpm, project.swing) / secondsPerTick;
      const { bank, bit } = hitsAt(project, pattern, tick, part);
      for (let pad = firstPad; pad < firstPad + 4; pad++) {
        if (!(bank?.[pad] & bit)) continue;
        const groove = stepGroove(project, pattern, part, tick, pad);
        for (const offset of hitOffsets(project, tick, groove)) {
          marks.push({ x: bar * rhythm.ticks + swung + offset / secondsPerTick, row: pad - firstPad, length: trim ? Math.max(1, groove?.gate || 0) : 1 });
        }
      }
      for (const note of notesAt(project, pattern, tick, part)) {
        if (note.pad < firstPad || note.pad >= firstPad + 4) continue;
        const x = bar * rhythm.ticks + swung + hitOffsets(project, tick, undefined, note)[0] / secondsPerTick;
        marks.push({ x, row: note.pad - firstPad, key: note.sliceRoll ? undefined : note.key, length: noteTicks(note) });
      }
    }
  }
  let minKey = 127, maxKey = 0;
  for (const mark of marks) if (mark.key !== undefined) {
    minKey = Math.min(minKey, mark.key);
    maxKey = Math.max(maxKey, mark.key);
  }
  const hasMelody = minKey <= maxKey;
  const fullWidth = rhythm.ticks * length;
  let viewWidth = fullWidth;
  if (trim) {
    const end = marks.reduce((last, mark) => Math.max(last, mark.x + mark.length), 0);
    if (!end) return { path: '', viewWidth: 0 };
    const bar = Math.floor((Math.min(end, fullWidth) - 0.000001) / rhythm.ticks);
    let beatEnd = bar * rhythm.ticks;
    for (const pulse of rhythm.pulses) {
      beatEnd += pulse;
      if (beatEnd >= end) break;
    }
    viewWidth = Math.min(fullWidth, beatEnd);
  }
  const path = marks.map(({ x, row, key, length: ticks }) => {
    const y = key === undefined ? (hasMelody ? 75 + row * 7 : 18 + row * 21) :
      maxKey === minKey ? 38 : 65 - (key - minKey) / (maxKey - minKey) * 58;
    return 'M' + x.toFixed(2) + ' ' + y.toFixed(1) + 'H' + Math.min(viewWidth, x + ticks).toFixed(2);
  }).join('');
  return { path, viewWidth };
}

export function appendSongPreview(block, project, lane, start, length, pattern) {
  const { path, viewWidth } = songPreviewPath(project, lane, start, length, pattern, true);
  if (!viewWidth) return false;
  block.style.inlineSize = (viewWidth / (rhythmFor(project).ticks * length) * 100) + '%';
  const svg = previewSvg('seq-pattern-preview', '0 0 ' + viewWidth + ' 100', path);
  if (svg) block.append(svg);
  return true;
}
