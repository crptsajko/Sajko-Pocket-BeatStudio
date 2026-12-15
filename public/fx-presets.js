// Presets store ordinary effect parameters, so they work in saved projects and offline rendering.
export const FX_PRESETS = {
  compressor: [
    ['off', 'Off', { compressor: 'off' }],
    ['glue', 'Bus glue', { compressor: 'glue' }],
    ['punch', 'Drum punch', { compressor: 'punch' }],
    ['smooth', 'Smooth level', { compressor: 'smooth' }],
    ['tight', 'Peak tame', { compressor: 'tight' }],
  ],
  saturation: [
    ['off', 'Off', { saturation: 0, satBias: 0, satMix: 100, satShape: 'soft' }],
    ['warm', 'Warm tape', { saturation: 30, satBias: 8, satMix: 65, satShape: 'tape' }],
    ['drums', 'Drum grit', { saturation: 56, satBias: 0, satMix: 70, satShape: 'soft' }],
    ['crunch', 'Hard crunch', { saturation: 68, satBias: -5, satMix: 75, satShape: 'hard' }],
    ['fold', 'Folded synth', { saturation: 42, satBias: 0, satMix: 45, satShape: 'fold' }],
  ],
  delay: [
    ['off', 'Off', { delayMix: 0, delayTime: 250, delayFeedback: 35, delayTone: 4200 }],
    ['slap', 'Short slap', { delayMix: 24, delayTime: 110, delayFeedback: 12, delayTone: 7000 }],
    ['tape', 'Dark tape echo', { delayMix: 32, delayTime: 320, delayFeedback: 48, delayTone: 2400 }],
    ['dub', 'Dub repeats', { delayMix: 42, delayTime: 420, delayFeedback: 60, delayTone: 3000 }],
    ['wide', 'Long echo', { delayMix: 24, delayTime: 680, delayFeedback: 42, delayTone: 6000 }],
  ],
  reverb: [
    ['off', 'Off', { reverb: 'room', reverbMix: 0, reverbTail: 430, reverbPre: 0 }],
    ['room', 'Drum room', { reverb: 'room', reverbMix: 22, reverbTail: 430, reverbPre: 8 }],
    ['plate', 'Vocal plate', { reverb: 'plate', reverbMix: 28, reverbTail: 1200, reverbPre: 20 }],
    ['hall', 'Wide hall', { reverb: 'hall', reverbMix: 32, reverbTail: 2400, reverbPre: 35 }],
    ['short', 'Short ambience', { reverb: 'room', reverbMix: 14, reverbTail: 220, reverbPre: 0 }],
  ],
  eq: [
    ['off', 'Flat / Off', { eqLow: 0, eqMid: 0, eqHigh: 0 }],
    ['bass', 'Bass weight', { eqLow: 5, eqMid: -2, eqHigh: 0 }],
    ['vocal', 'Vocal presence', { eqLow: -3, eqMid: 3, eqHigh: 2 }],
    ['dark', 'Dark sample', { eqLow: 2, eqMid: -1, eqHigh: -6 }],
    ['air', 'Open highs', { eqLow: -2, eqMid: 0, eqHigh: 4 }],
  ],
  filter: [
    ['off', 'Off', { filterMix: 0, filterFrequency: 1200, filterQ: 1, filterType: 'lowpass' }],
    ['mellow', 'Mellow low-pass', { filterMix: 100, filterFrequency: 2200, filterQ: .7, filterType: 'lowpass' }],
    ['radio', 'Radio band', { filterMix: 100, filterFrequency: 1400, filterQ: 1.5, filterType: 'bandpass' }],
    ['thin', 'Cut the low end', { filterMix: 100, filterFrequency: 220, filterQ: .7, filterType: 'highpass' }],
    ['resonant', 'Resonant sweep', { filterMix: 100, filterFrequency: 900, filterQ: 6, filterType: 'lowpass' }],
  ],
  bitcrusher: [
    ['off', 'Off', { crushMix: 0, crushBits: 12 }],
    ['subtle', 'Sampler 12-bit', { crushMix: 55, crushBits: 12 }],
    ['vintage', 'Crunchy 8-bit', { crushMix: 65, crushBits: 8 }],
    ['broken', 'Broken 5-bit', { crushMix: 70, crushBits: 5 }],
    ['dust', 'Lo-fi blend', { crushMix: 32, crushBits: 6 }],
  ],
  chorus: [
    ['off', 'Off', { chorusMix: 0, chorusRate: .8, chorusDepth: 4 }],
    ['gentle', 'Gentle width', { chorusMix: 25, chorusRate: .5, chorusDepth: 3 }],
    ['keys', 'Keys ensemble', { chorusMix: 38, chorusRate: 1.1, chorusDepth: 6 }],
    ['slow', 'Slow shimmer', { chorusMix: 45, chorusRate: .3, chorusDepth: 8 }],
    ['warble', 'Fast warble', { chorusMix: 55, chorusRate: 3, chorusDepth: 7 }],
  ],
  phaser: [
    ['off', 'Off', { phaserMix: 0, phaserRate: .5, phaserDepth: 50 }],
    ['slow', 'Slow sweep', { phaserMix: 40, phaserRate: .3, phaserDepth: 50 }],
    ['drums', 'Moving drums', { phaserMix: 32, phaserRate: 1.2, phaserDepth: 65 }],
    ['deep', 'Deep phase', { phaserMix: 70, phaserRate: .6, phaserDepth: 85 }],
    ['fast', 'Fast spin', { phaserMix: 48, phaserRate: 2.5, phaserDepth: 55 }],
  ],
  tremolo: [
    ['off', 'Off', { tremoloDepth: 0, tremoloRate: 4 }],
    ['soft', 'Soft pulse', { tremoloDepth: 25, tremoloRate: 3 }],
    ['chop', 'Rhythmic chop', { tremoloDepth: 75, tremoloRate: 4 }],
    ['flutter', 'Fast flutter', { tremoloDepth: 55, tremoloRate: 9 }],
    ['slow', 'Slow swell', { tremoloDepth: 45, tremoloRate: .8 }],
  ],
  limiter: [
    ['off', 'Off', { limiterOn: 0, limiterThreshold: -1, limiterRelease: 100 }],
    ['peaks', 'Gentle peaks', { limiterOn: 1, limiterThreshold: -1, limiterRelease: 100 }],
    ['drums', 'Drum peaks', { limiterOn: 1, limiterThreshold: -3, limiterRelease: 60 }],
    ['smooth', 'Smooth ceiling', { limiterOn: 1, limiterThreshold: -2, limiterRelease: 180 }],
  ],
};

export const EXTRA_FX = {
  eq: { title: '3-band EQ', description: 'Shape low, mid and high frequencies.', fields: [
    ['eqLow', 'Low · 180 Hz', -12, 12, 1, 'dB'], ['eqMid', 'Mid · 1 kHz', -12, 12, 1, 'dB'], ['eqHigh', 'High · 5 kHz', -12, 12, 1, 'dB'],
  ] },
  filter: { title: 'Filter', description: 'Shape the tone with a resonant filter.', fields: [
    ['filterFrequency', 'Frequency', 80, 16000, 10, 'Hz'], ['filterQ', 'Resonance', .1, 12, .1, 'Q'], ['filterMix', 'Mix', 0, 100, 1, '%'],
  ], select: ['filterType', 'Type', [['lowpass', 'Low-pass'], ['highpass', 'High-pass'], ['bandpass', 'Band-pass']]] },
  bitcrusher: { title: 'Bitcrusher', description: 'Reduce amplitude resolution for digital grit.', fields: [
    ['crushBits', 'Bit depth', 4, 16, 1, 'bit'], ['crushMix', 'Mix', 0, 100, 1, '%'],
  ] },
  chorus: { title: 'Chorus', description: 'A moving delayed voice adds depth.', fields: [
    ['chorusRate', 'Rate', .1, 5, .1, 'Hz'], ['chorusDepth', 'Depth', 0, 10, 1, 'ms'], ['chorusMix', 'Mix', 0, 100, 1, '%'],
  ] },
  phaser: { title: 'Phaser', description: 'Move four all-pass filters through the signal.', fields: [
    ['phaserRate', 'Rate', .1, 5, .1, 'Hz'], ['phaserDepth', 'Depth', 0, 100, 1, '%'], ['phaserMix', 'Mix', 0, 100, 1, '%'],
  ] },
  tremolo: { title: 'Tremolo', description: 'Modulate the signal volume.', fields: [
    ['tremoloRate', 'Rate', .1, 12, .1, 'Hz'], ['tremoloDepth', 'Depth', 0, 100, 1, '%'],
  ] },
  limiter: { title: 'Limiter', description: 'Fast compression for peaks; not a true-peak limiter.', fields: [
    ['limiterThreshold', 'Threshold', -24, 0, 1, 'dB'], ['limiterRelease', 'Release', 20, 500, 1, 'ms'],
  ], select: ['limiterOn', 'Enabled', [['0', 'Off'], ['1', 'On']]] },
};

export function presetFor(key, fx, getValue = (field) => fx[field]) {
  const preset = FX_PRESETS[key].find(([, , values]) =>
    Object.entries(values).every(([field, value]) => getValue(field) === value));
  return preset?.[0] ?? 'custom';
}
