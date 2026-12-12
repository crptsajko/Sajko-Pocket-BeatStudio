import { editWave } from './wave-edit.js';

export const MIN_PREVIEW_CLIP = .008;

export function clipRange(duration, from, to) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(from) || !Number.isFinite(to)) return null;
  const start = Math.max(0, Math.min(duration, from));
  const end = Math.max(0, Math.min(duration, to));
  return end - start >= MIN_PREVIEW_CLIP - 1e-8 ? { start, end } : null;
}

export function cutPreview(sample, start, end) {
  const duration = sample.channels[0].length / sample.rate;
  const range = clipRange(duration, start, end);
  if (!range) return null;
  return editWave(sample, range.start / duration, range.end / duration, 'crop');
}
