export function takeRange(from, to) {
  if (from === '' || to === '') return null;
  const startMs = Math.round(Number(from) * 1000);
  const endMs = Math.round(Number(to) * 1000);
  const durationMs = endMs - startMs;
  return Number.isFinite(durationMs) && startMs >= 0 && startMs % 1000 === 0 && endMs <= 360000000 && durationMs >= 250 && durationMs <= 59000
    ? { startMs, durationMs } : null;
}

// Keep timing on the audio thread, including when the player tab is foregrounded.
export function createTakeBuffer(rate, durationMs, limitWaitMs = 45000) {
  const length = Math.round(rate * durationMs / 1000);
  const waitLimit = Math.round(rate * limitWaitMs / 1000);
  let waited = 0;
  let written = 0;
  let tracks;
  return {
    push(channels, frames) {
      if (!channels.length || length === written) {
        if (!tracks) waited += frames;
        return !tracks && waited >= waitLimit ? 'empty' : null;
      }
      let first = 0;
      let began = false;
      if (!tracks) {
        const hits = channels[0].findIndex((value, i) => Math.abs(value) >= .0015 || Math.abs(channels[1]?.[i] ?? 0) >= .0015);
        if (hits < 0) {
          waited += frames;
          return waited >= waitLimit ? 'empty' : null;
        }
        first = hits;
        began = true;
        tracks = channels.slice(0, 2).map(() => new Float32Array(length));
      }
      const count = Math.min(length - written, channels[0].length - first);
      tracks.forEach((track, i) => track.set((channels[i] ?? channels[0]).subarray(first, first + count), written));
      written += count;
      return written === length ? 'ready' : began ? 'recording' : null;
    },
    result: () => tracks,
  };
}
