import { createTakeBuffer } from './take-range.js';

class TakeCapture extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.take = createTakeBuffer(sampleRate, processorOptions.durationMs);
  }

  process([channels], [output]) {
    const state = this.take.push(channels, output[0].length);
    if (state === 'ready') {
      const tracks = this.take.result();
      this.port.postMessage({ state, tracks, rate: sampleRate }, tracks.map((track) => track.buffer));
    } else if (state) this.port.postMessage({ state });
    return state !== 'ready' && state !== 'empty';
  }
}
registerProcessor('sajo-take', TakeCapture);
