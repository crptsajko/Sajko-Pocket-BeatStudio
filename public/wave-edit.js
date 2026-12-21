const clip = (value, min, max) => Math.max(min, Math.min(max, value));
const MIN_VIEW = 1 / 64;

export function createWaveView() {
  let start = 0;
  let span = 1;
  function show(center, width) {
    span = clip(width, MIN_VIEW, 1);
    start = clip(center - span / 2, 0, 1 - span);
  }
  return {
    state: () => ({ start, span, end: start + span, zoom: 1 / span }),
    fit: (from, to) => show((from + to) / 2, to - from),
    zoom: (scale, center = start + span / 2) => show(center, span / scale),
    pinch: (initialSpan, distance, nextDistance, anchor, midpoint) => {
      span = clip(initialSpan * distance / Math.max(1, nextDistance), MIN_VIEW, 1);
      start = clip(anchor - clip(midpoint, 0, 1) * span, 0, 1 - span);
    },
    scroll: (fraction) => { start = clip(fraction, 0, 1) * (1 - span); },
    reset: () => show(.5, 1),
    toFraction: (relative) => clip(start + relative * span, 0, 1),
    toView: (fraction) => (fraction - start) / span,
  };
}

export function editingRegion(sample, start, end) {
  const frames = sample.channels[0].length;
  const first = clip(Math.round(start * frames), 0, frames - 1);
  return { first, last: clip(Math.round(end * frames), first + 1, frames) };
}

export function editWave(sample, start, end, operation, fadeMs = 15) {
  const { first, last } = editingRegion(sample, start, end);
  if (operation === 'crop') {
    const { loopSlices, ...audio } = sample;
    return { ...audio, channels: sample.channels.map((data) => data.slice(first, last)) };
  }
  if (operation === 'normalize') {
    let peak = 0;
    for (const data of sample.channels) {
      for (let i = first; i < last; i++) peak = Math.max(peak, Math.abs(data[i]));
    }
    if (peak < .0001) return null;
    return { ...sample, channels: sample.channels.map((data) => {
      const edited = data.slice();
      for (let i = first; i < last; i++) edited[i] *= .95 / peak;
      return edited;
    }) };
  }
  if (operation !== 'fade-in' && operation !== 'fade-out') return null;
  const frames = clip(Math.round(sample.rate * fadeMs / 1000), 1, last - first);
  return { ...sample, channels: sample.channels.map((data) => {
    const edited = data.slice();
    for (let i = 0; i < frames; i++) {
      const frame = operation === 'fade-in' ? first + i : last - i - 1;
      edited[frame] *= i / Math.max(1, frames - 1);
    }
    return edited;
  }) };
}
