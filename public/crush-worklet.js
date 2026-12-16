class SajoRateCrusher extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'rate', defaultValue: 0, minValue: 0, maxValue: 24000, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.phase = 1;
    this.held = new Float32Array(2);
  }

  process(inputs, outputs, parameters) {
    const channels = inputs[0], output = outputs[0];
    if (!channels.length) {
      this.phase = 1;
      this.held.fill(0);
      return true;
    }
    const rate = parameters.rate[0];
    if (rate <= 0 || rate >= sampleRate) {
      output.forEach((channel, i) => channel.set(channels[i] ?? channels[0]));
      this.phase = 1;
      return true;
    }
    for (let frame = 0; frame < output[0].length; frame++) {
      if (this.phase >= 1) {
        this.phase -= 1;
        for (let ch = 0; ch < output.length; ch++) this.held[ch] = (channels[ch] ?? channels[0])[frame];
      }
      for (let ch = 0; ch < output.length; ch++) output[ch][frame] = this.held[ch];
      this.phase += rate / sampleRate;
    }
    return true;
  }
}
registerProcessor('sajo-rate-crusher', SajoRateCrusher);
