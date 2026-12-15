export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
export const PROGRESSIONS = {
  pop: { major: 'I – V – vi – IV', minor: 'i – v – VI – iv', degrees: [0, 4, 5, 3] },
  soul: { major: 'ii – V – I – vi', minor: 'ii° – v – i – VI', degrees: [1, 4, 0, 5] },
  loop: { major: 'I – vi – IV – V', minor: 'i – VI – iv – v', degrees: [0, 5, 3, 4] },
};
export const midiName = (key) => NOTE_NAMES[key % 12] + (Math.floor(key / 12) - 1);

export function progressionNotes(root, scale, progression, octave) {
  const steps = SCALES[scale];
  return PROGRESSIONS[progression].degrees.map((degree) =>
    [0, 2, 4].map((offset) => {
      const index = degree + offset;
      return 12 * (octave + 1) + root + steps[index % 7] + Math.floor(index / 7) * 12;
    }));
}

const RATE = 44100;
const harmonics = {
  sine: (n) => n === 1 ? 1 : 0,
  triangle: (n) => n % 2 ? (-1) ** ((n - 1) / 2) / n ** 2 : 0,
  saw: (n) => (-1) ** (n + 1) / n,
  square: (n) => n % 2 ? 1 / n : 0,
};

export function renderTone({ shape, cutoff, attack, decay, sustain }, key = 60, seconds = 8) {
  const frequency = 440 * 2 ** ((key - 69) / 12);
  // A bounded wavetable avoids allocating or scheduling oscillators per voice.
  const size = 1024;
  const partials = [];
  let weight = 0;
  for (let n = 1; n <= 48 && frequency * n < RATE * .25; n++) {
    const coefficient = harmonics[shape](n) / Math.sqrt(1 + (frequency * n / cutoff) ** 4);
    if (!coefficient) continue;
    partials.push({ n, coefficient });
    weight += Math.abs(coefficient);
  }
  const wave = Float32Array.from({ length: size }, (_, i) => partials.reduce((sum, { n, coefficient }) =>
    sum + Math.sin(2 * Math.PI * n * i / size) * coefficient, 0) / weight);
  const channel = new Float32Array(Math.round(RATE * seconds));
  for (let i = 0; i < channel.length; i++) {
    const t = i / RATE;
    const level = t < attack ? t / attack : sustain + (1 - sustain) * Math.exp(-(t - attack) / decay);
    const phase = (t * frequency % 1) * size;
    const j = Math.floor(phase);
    const sample = wave[j] + (wave[(j + 1) % size] - wave[j]) * (phase - j);
    channel[i] = .68 * level * Math.max(0, Math.min(1, (seconds - t - 1 / RATE) / .045)) * sample;
  }
  return { name: 'Synth · ' + shape + ' · ' + midiName(key), channels: [channel], rate: RATE };
}
