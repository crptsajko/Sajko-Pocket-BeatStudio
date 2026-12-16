export const FX_CONTROLS = {
  filter: [
    ['filterSlope', 'Slope', 12, 24, 12, 'dB/oct', 12],
  ],
  bitcrusher: [
    ['crushRate', 'Sample rate (0 = native)', 0, 24000, 500, 'Hz', 0],
    ['crushDrive', 'Input drive', 0, 24, .5, 'dB', 0],
    ['crushOutput', 'Wet output', -24, 6, .5, 'dB', 0],
  ],
  compressor: [
    ['compMix', 'Parallel mix', 0, 100, 1, '%', 100],
  ],
  saturation: [
    ['satOutput', 'Output trim', -24, 12, .5, 'dB', 0],
  ],
  chorus: [
    ['chorusDelay', 'Voice delay', 12, 35, .5, 'ms', 18],
    ['chorusStereo', 'Stereo spread', 0, 100, 1, '%', 0],
  ],
  phaser: [
    ['phaserCenter', 'Sweep center', 200, 5000, 10, 'Hz', 900],
    ['phaserQ', 'Resonance', .2, 4, .1, 'Q', .7],
  ],
  tremolo: [
    ['tremoloMix', 'Mix', 0, 100, 1, '%', 100],
  ],
  delay: [
    ['delayLowCut', 'Feedback low cut', 0, 1800, 10, 'Hz', 0],
    ['delayCross', 'Cross feedback', 0, 100, 1, '%', 0],
  ],
  reverb: [
    ['reverbLowCut', 'Wet low cut', 0, 1800, 10, 'Hz', 0],
    ['reverbHighCut', 'Wet high cut', 1000, 20000, 100, 'Hz', 20000],
  ],
  limiter: [
    ['limiterInput', 'Input gain', 0, 18, .5, 'dB', 0],
    ['limiterCeiling', 'Clip ceiling', -12, 0, .1, 'dBFS', 0],
  ],
};
export const DELAY_DIVISIONS = { '1/16': .25, '1/8T': 1 / 3, '1/8': .5, '1/8D': .75, '1/4': 1 };
export function delayMilliseconds(fx, bpm) {
  const beats = DELAY_DIVISIONS[fx.delaySync];
  return beats && Number.isFinite(bpm) && bpm > 0 ? 60000 / bpm * beats : fx.delayTime;
}

export const FX_SELECTS = {
  delay: [['delaySync', 'Tempo sync', [['free', 'Free (ms)'], ...Object.keys(DELAY_DIVISIONS).map((id) => [id, id === '1/8D' ? '1/8 dotted' : id])]]],
  saturation: [['satOversample', 'Oversampling', [['none', 'Off'], ['2x', '2×'], ['4x', '4×']]]],
  tremolo: [['tremoloWave', 'LFO wave', [['sine', 'Sine'], ['triangle', 'Triangle'], ['square', 'Square'], ['sawtooth', 'Saw']]]],
  limiter: [['limiterMode', 'Output mode', [['compress', 'Compression only'], ['ceiling', 'Sample ceiling (clip)']]]],
};
export const FILTER_TYPES = ['lowpass', 'highpass', 'bandpass', 'notch', 'allpass'];
export const ADVANCED_FX = Object.fromEntries([
  ...Object.values(FX_CONTROLS).flat().map(([field,,,,,, value]) => [field, value]),
  ...Object.values(FX_SELECTS).flat().map(([field,, options]) => [field, options[0][0]]),
]);
