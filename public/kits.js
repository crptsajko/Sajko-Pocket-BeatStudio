import { makeKit, clamp, BUILTIN_SOURCE } from './audio.js?v=credits.1';

const descriptions = [
  { id: 'factory', name: 'Factory Kit', desc: 'The original SAJKO Pocket BeatStudio sounds' },
  { id: 'jazz', name: 'After Hours Jazz', desc: 'Brushes, walking bass and minor ninths', bpm: 104, tune: [-3,-2,-2,-3], grit: .05, swing: .16, root: 49, chord: [0,3,7,10,14], drums: [[0,9],[4,12],[2,6,10,14],[0,4,8,12]] },
  { id: 'soul', name: 'Velvet Soul', desc: 'Warm drums, bass and lush sevenths', bpm: 84, tune: [-2,-4,-1,-2], grit: .12, swing: .10, root: 46, chord: [0,4,7,11], drums: [[0,6,10],[4,12],[2,6,10,14],[12]] },
  { id: 'funk', name: 'Pocket Funk', desc: 'Tight breaks, plucked bass and keys', bpm: 108, tune: [1,3,2,1], grit: .16, swing: .04, root: 45, chord: [0,4,7,10,14], drums: [[0,3,7,8,11],[4,12,15],[0,2,4,6,8,10,12,14],[11]] },
  { id: 'boom', name: 'Dust Tape', desc: 'Boom bap drums and lo-fi loops', bpm: 92, tune: [-4,-5,-4,-3], grit: .52, swing: .20, root: 44, chord: [0,3,7,10], drums: [[0,7,9,14],[4,12],[2,4,6,10,12,14],[14]] },
  { id: 'trap', name: 'Night Shift Trap', desc: '808s, sharp hats and dark melodies', bpm: 142, tune: [-6,5,5,3], grit: .24, swing: 0, root: 42, chord: [0,3,7,13], drums: [[0,3,10,14],[8],[0,2,4,6,8,10,12,13,14,15],[6,14]] },
  { id: 'house', name: 'Warehouse House', desc: 'Four on the floor, stabs and bass', bpm: 124, tune: [0,2,4,4], grit: .20, swing: 0, root: 43, chord: [0,3,7,10,15], drums: [[0,4,8,12],[4,12],[1,5,9,13],[2,6,10,14]] },
  { id: 'garage', name: 'Break Room', desc: 'Two-step shuffles and bright chords', bpm: 132, tune: [-1,4,3,1], grit: .28, swing: .16, root: 47, chord: [0,4,7,11,14], drums: [[0,6,10],[4,12,15],[2,3,6,10,11,14],[7,15]] },
];

export const kits = descriptions;
const names = ['Kick', 'Snare', 'Closed Hat', 'Open Hat', 'Clap', 'Rim', 'Shaker', 'Ride',
  'Low Tom', 'High Tom', 'Cowbell', 'Tambourine', 'Drum Loop', 'Bass Loop', 'Keys Loop', 'Perc Loop'];
const hz = (key) => 440 * 2 ** ((key - 69) / 12);
const tau = Math.PI * 2;

export function createKitLibrary() {
  // Source one-shots are small. Variants and longer loops are rendered only on first use.
  const base = makeKit();
  const cache = new Map();
  const byId = new Map(kits.map((kit) => [kit.id, kit]));
  const getKit = (id) => byId.get(id) ?? kits[0];
  return {
    title(id, pad) {
      const kit = getKit(id);
      if (!kit.bpm) return base[pad].name;
      return pad >= 12 ? names[pad] + ' · ' + kit.bpm : (pad === 0 && id === 'trap') ? '808 Kick' : names[pad];
    },
    sample(id, pad) {
      const kit = getKit(id);
      if (!kit.bpm) return base[pad];
      if (!cache.has(id)) {
        if (cache.size >= 4) cache.delete(cache.keys().next().value);
        cache.set(id, []);
      }
      const slots = cache.get(id);
      if (!slots[pad]) slots[pad] = pad < 12 ? variant(base[pad], kit, pad) : loop(base, kit, pad);
      return slots[pad];
    },
  };
}

export function sampleFolders(library) {
  const steps = (start, count) => Array.from({ length: count }, (_, i) => start + i);
  const entry = (kit, slot, detail) => ({
    filename: library.title(kit.id, slot),
    detail: [detail, 'Sajko · synthesized'].filter(Boolean).join(' · '),
    getSample: () => library.sample(kit.id, slot),
  });
  return [
    { title: 'Drums', entries: steps(0, 12).map((slot) => entry(kits[0], slot)) },
    { title: 'Bass, instruments & FX', entries: steps(12, 4).map((slot) => entry(kits[0], slot)) },
    { title: 'Loops', entries: kits.filter((kit) => kit.bpm).flatMap((kit) =>
      steps(12, 4).map((slot) => entry(kit, slot, kit.name))) },
    { title: 'Kits', children: kits.map((kit) => ({
      title: kit.name, entries: steps(0, 16).map((slot) => entry(kit, slot)),
    })) },
  ];
}

function variant(sample, kit, pad) {
  const base = sample.channels[0];
  const speed = 2 ** ((kit.tune[pad % 4] + (pad >= 4 ? pad % 3 - 1 : 0)) / 12);
  const data = new Float32Array(Math.ceil(base.length / speed));
  let smooth = 0;
  for (let i = 0; i < data.length; i++) {
    const idx = i * speed;
    const k = Math.floor(idx);
    const signal = base[k] + ((base[k + 1] ?? 0) - base[k]) * (idx - k);
    smooth += (signal - smooth) * (1 - kit.grit);
    data[i] = clamp(Math.tanh(smooth * (1 + kit.grit * 1.8)) * 1.07, -1, 1);
  }
  return { ...sample, name: pad === 0 && kit.id === 'trap' ? '808 Kick' : names[pad], channels: [data] };
}

function loop(base, kit, pad) {
  const rate = 22050;
  const step = 15 / kit.bpm;
  const data = new Float32Array(Math.round(16 * step * rate));
  const startAt = (i) => Math.round((i + (i % 2 ? kit.swing : 0)) * step * rate);
  if (pad === 12 || pad === 15) {
    const lanes = pad === 12 ? [0, 1, 2, 3] : [4, 6, 5, 7];
    lanes.forEach((lane, track) => {
      const hit = variant(base[lane], kit, lane);
      const audio = hit.channels[0];
      const skip = hit.rate / rate;
      for (const i of kit.drums[track]) {
        const at = startAt(i);
        const gain = track === 0 ? .55 : (i % 4 ? .23 : .35);
        for (let j = 0; j * skip < audio.length; j++) data[(at + j) % data.length] += audio[Math.floor(j * skip)] * gain;
      }
    });
  } else {
    const bass = pad === 13;
    const notes = kit.id === 'jazz' ? [[0,0],[4,3],[8,5],[12,7],[14,10]] :
      kit.id === 'trap' ? [[0,0],[3,0],[8,-2],[14,5]] : [[0,0],[3,7],[6,12],[8,0],[11,3],[14,7]];
    for (const [i, offset] of (bass ? notes : [[0,0],[kit.id === 'jazz' ? 6 : 4,0],[8,kit.id === 'soul' ? 5 : -2],[13,0]])) {
      const at = startAt(i);
      const length = Math.min(data.length - at, Math.round((bass ? kit.id === 'trap' ? 3 : 2 : 4) * step * rate));
      const freqs = (bass ? [0] : kit.chord).map((pitch) => tau * hz(kit.root + offset + pitch + (bass ? -12 : 0)) / rate);
      for (let j = 0; j < length; j++) {
        const t = j / rate;
        const gain = Math.min(1, t * 150, (length - j) / 120) * Math.exp(-t * (bass ? 4 : 3.2));
        let signal = 0;
        for (const freq of freqs) signal += Math.sin(freq * j) + .16 * Math.sin(freq * j * 2);
        data[at + j] += signal * gain * (bass ? .5 : .3 / freqs.length);
      }
    }
  }
  for (let i = 0; i < data.length; i++) data[i] = clamp(data[i], -1, 1);
  return { name: names[pad] + ' · ' + kit.bpm, rate, channels: [data], bpm: kit.bpm, source: { ...BUILTIN_SOURCE } };
}
