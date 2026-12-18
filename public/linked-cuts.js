import { extractSlice, MIN_SLICE_SECONDS } from './sample-analysis.js?v=groove.1';

export function cutSource(group, regions) {
  return { group, boundaries: [regions[0].start, ...regions.map(({ end }) => end)] };
}

export function readCutSource(value, length) {
  if (!value || typeof value.group !== 'string' || !/^[a-z0-9-]{1,80}$/i.test(value.group) ||
      !Array.isArray(value.boundaries) || value.boundaries.length < 3 || value.boundaries.length > 33 ||
      !value.boundaries.every((boundary, i, list) => Number.isFinite(boundary) && boundary >= 0 && boundary <= 1 &&
        (!i || (boundary - list[i - 1]) * length >= MIN_SLICE_SECONDS - 1e-7))) return;
  return { group: value.group, boundaries: [...value.boundaries] };
}

export function linkedUpdates(samples, sample, previous) {
  const { group, boundaries } = sample.cutSource;
  const entries = [];
  for (const [pad, current] of Object.entries(samples)) {
    if (current.slice?.group !== group) continue;
    const { index } = current.slice;
    const start = boundaries[index], end = boundaries[index + 1];
    if (end === undefined || (previous?.[index] === start && previous[index + 1] === end)) continue;
    // Keep pad settings and naming; only replace the audio from the source range.
    const { channels } = extractSlice(sample, { start, end }, index);
    entries.push({ pad: Number(pad), sample: { ...current, channels } });
  }
  return entries;
}
