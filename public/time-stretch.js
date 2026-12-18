import { editingRegion } from './wave-edit.js';

export const stretchRatio = (sourceBpm, targetBpm) => sourceBpm / targetBpm;

// Waveform similarity overlap-add: each grain plays at the original sample rate.
// Align each overlap to a matching waveform across all channels before blending.
export function stretchChannels(channels, rate, ratio) {
  const frames = channels[0].length;
  const size = Math.round(frames * ratio);
  if (!(ratio >= .5 && ratio <= 2) || size > 60 * rate ||
      size * channels.length * Float32Array.BYTES_PER_ELEMENT > 32 * 1024 * 1024) {
    throw new Error('Choose a shorter trim or a tempo between half and twice the source tempo.');
  }
  if (ratio === 1) return channels;
  const hop = Math.round(rate * .025);
  if (frames < hop * 3 || size < hop * 3) throw new Error('Select a longer section of audio to stretch.');
  const output = channels.map((channel) => {
    const result = new Float32Array(size);
    result.set(channel.subarray(0, hop));
    return result;
  });
  const search = Math.round(rate * .015);
  const coarse = Math.max(2, Math.round(rate / 8000));
  const overlap = hop;
  for (let at = hop; at < size; at += hop) {
    const count = Math.min(2 * hop, size - at);
    // Align the last grain with the end of the source, rather than dropping its tail.
    const expected = Math.min(frames - count, Math.round(at / ratio));
    const low = Math.max(0, expected - search);
    const high = Math.min(frames - count, expected + search);
    const blend = Math.min(count, overlap);
    let best = expected;
    if (at + count === size) best = frames - count;
    else {
      let score = -Infinity;
      function evaluate(candidate, stride) {
        let corr = 0, energyA = 0, energyB = 0;
        for (let ch = 0; ch < channels.length; ch++) {
          const input = channels[ch], result = output[ch];
          for (let i = 0; i < blend; i += stride) {
            const a = result[at + i], b = input[candidate + i];
            corr += a * b; energyA += a * a; energyB += b * b;
          }
        }
        // Prefer the requested position on silence or among near-identical matches.
        return corr / Math.sqrt(energyA * energyB + 1e-24) - .025 * Math.abs(candidate - expected) / search;
      }
      for (let candidate = low; candidate <= high; candidate += coarse * 2) {
        const value = evaluate(candidate, coarse * 4);
        if (value > score) { score = value; best = candidate; }
      }
      const center = best;
      score = -Infinity;
      for (let candidate = Math.max(low, center - coarse * 2); candidate <= Math.min(high, center + coarse * 2); candidate++) {
        const value = evaluate(candidate, coarse);
        if (value > score) { score = value; best = candidate; }
      }
    }
    for (let ch = 0; ch < channels.length; ch++) {
      const input = channels[ch], result = output[ch];
      // If this grain only has room for its overlap, still reach the original tail.
      for (let i = 0; i < blend; i++) {
        const mix = (i + 1) / blend;
        result[at + i] += (input[best + i] - result[at + i]) * mix;
      }
      result.set(input.subarray(best + blend, best + count), at + blend);
    }
  }
  return output;
}

export async function renderStretchedSample(sample, settings, sourceBpm, targetBpm) {
  const portable = globalThis.SajoPortable?.stretchWorkerUrl;
  const { first, last } = editingRegion(sample, settings.start, settings.end);
  const frames = last - first;
  const ratio = stretchRatio(sourceBpm, targetBpm);
  if (!(ratio >= .5 && ratio <= 2) || frames * ratio > 60 * sample.rate ||
      frames * ratio * sample.channels.length * Float32Array.BYTES_PER_ELEMENT > 32 * 1024 * 1024) {
    throw new Error('Choose a shorter trim or a tempo between half and twice the source tempo.');
  }
  // Chromium treats local files as opaque origins. An inline classic worker can
  // run the portable IIFE there; hosted builds use the regular module worker.
  const worker = portable ? new Worker(portable) : new Worker('./stretch-worker.js', { type: 'module' });
  try {
    const channels = sample.channels.map((channel) => {
      const trim = channel.slice(first, last);
      return settings.reverse ? trim.reverse() : trim;
    });
    const result = await new Promise((resolve, reject) => {
      worker.addEventListener('message', ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.channels), { once: true });
      worker.addEventListener('error', () => reject(new Error('Time stretch could not start on this device.')), { once: true });
      worker.postMessage({ channels, rate: sample.rate, ratio }, channels.map(({ buffer }) => buffer));
    });
    return { name: sample.name.slice(0, 370) + ' · ' + targetBpm + ' BPM', rate: sample.rate, channels: result,
      bpm: targetBpm, ...(sample.source && { source: sample.source }) };
  } finally {
    worker.terminate();
  }
}
