const MIN_INTERVAL = 200;
const MAX_INTERVAL = 1800;
const WINDOW = 5;

export function createTapTempo(min = 40, max = 240) {
  let previous;
  let intervals = [];
  return {
    reset() {
      previous = undefined;
      intervals = [];
    },
    tap(time) {
      const elapsed = previous === undefined ? Infinity : time - previous;
      if (elapsed < MIN_INTERVAL) return { taps: intervals.length + 1, bpm: null, ignored: true };
      previous = time;
      if (elapsed > MAX_INTERVAL) intervals = [];
      else {
        intervals.push(elapsed);
        if (intervals.length > WINDOW) intervals.shift();
      }
      if (intervals.length < 2) return { taps: intervals.length + 1, bpm: null, ignored: false };

      const ordered = [...intervals].sort((a, b) => a - b);
      const middle = Math.floor(ordered.length / 2);
      const median = ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
      const matching = ordered.filter((interval) => Math.abs(interval - median) <= median * .24);
      let bpm = null;
      if (matching.length >= 2) {
        const average = matching.reduce((sum, interval) => sum + interval, 0) / matching.length;
        bpm = Math.max(min, Math.min(max, Math.round(60_000 / average)));
      }
      return { taps: intervals.length + 1, bpm, ignored: false };
    },
  };
}
