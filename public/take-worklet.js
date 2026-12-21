import { createTakeBuffer } from './take-range.js';

class TakeCapture extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.take = createTakeBuffer(sampleRate, processorOptions.durationMs);
    this.startFrame = processorOptions.startFrame;
    if (Number.isInteger(this.startFrame)) {
      this.tracks = Array.from({ length: 2 }, () => new Float32Array(Math.round(sampleRate * processorOptions.durationMs / 1000)));
      this.written = 0;
    }
  }

  process([channels], [output]) {
    if (this.tracks) {
      const frames = output[0].length;
      const skip = Math.max(0, this.startFrame - currentFrame);
      if (skip >= frames) return true;
      const count = Math.min(frames - skip, this.tracks[0].length - this.written);
      this.tracks.forEach((track, index) => {
        const data = channels[index] ?? channels[0];
        if (data) track.set(data.subarray(skip, skip + count), this.written);
      });
      this.written += count;
      if (this.written < this.tracks[0].length) return true;
      this.port.postMessage({ state: 'ready', tracks: this.tracks, rate: sampleRate }, this.tracks.map((track) => track.buffer));
      return false;
    }
    const state = this.take.push(channels, output[0].length);
    if (state === 'ready') {
      const tracks = this.take.result();
      this.port.postMessage({ state, tracks, rate: sampleRate }, tracks.map((track) => track.buffer));
    } else if (state) this.port.postMessage({ state });
    return state !== 'ready' && state !== 'empty';
  }
}
registerProcessor('sajo-take', TakeCapture);
