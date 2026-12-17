import { starterProject } from './audio.js?v=sample-workflow.1';
import { upgradeProject } from './song.js';

const rate = 22050;

// These instruments are synthesized specifically for this demo; no recordings are bundled.
function instrument(name, seconds, voice) {
  const data = new Float32Array(Math.round(rate * seconds));
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const end = Math.min(1, (data.length - i) / (rate * .035));
    data[i] = voice(t) * end;
  }
  return { name, rate, channels: [data] };
}

function demoInstruments() {
  const tau = 2 * Math.PI;
  const bass = instrument('Noir sub', 1.15, (t) => {
    const envelope = Math.min(1, t * 90) * Math.exp(-t * 3);
    return envelope * (.65 * Math.sin(tau * 65.406 * t) + .13 * Math.sin(tau * 130.812 * t));
  });
  const keys = instrument('Midnight minor keys', 1.9, (t) => {
    const attack = Math.min(1, t * 60);
    const chord = [261.626, 311.127, 391.995, 466.164, 587.330];
    const sound = chord.reduce((sum, f, i) => sum + (Math.sin(tau * f * t + .5 * Math.sin(tau * f * 2 * t) * Math.exp(-t * 5)) +
      .18 * Math.sin(tau * f * 2 * t)) * (i === 4 ? .48 : 1), 0);
    return attack * Math.exp(-t * 2.9) * sound * .115;
  });
  const bell = instrument('Distant bell', 1.25, (t) =>
    Math.min(1, t * 100) * Math.exp(-t * 3.8) * (.26 * Math.sin(tau * 783.991 * t) +
      .11 * Math.sin(tau * 1567.982 * t) + .05 * Math.sin(tau * 2351.973 * t)));
  return { 12: bass, 13: keys, 14: bell };
}

function addHits(bar, pad, steps) {
  for (const step of steps) bar.patterns[pad] |= 1 << step;
}
function addNotes(bar, pad, notes) {
  for (const [step, key, velocity, ticks] of notes) {
    bar.notes[step].push({ pad, key, velocity, ticks });
  }
}

export function makeDemoProject() {
  const project = upgradeProject(starterProject());
  project.name = 'Midnight Blocks · Demo';
  project.bpm = 90;
  project.swing = 28;
  project.master = 70;
  project.kits = ['boom', 'empty', 'empty', 'empty'];
  project.samples = demoInstruments();
  project.demoSong = true;
  project.patternLengths.fill(2);
  for (let pattern = 0; pattern < 4; pattern++) {
    project.patterns[pattern].fill(0);
    project.notes[pattern].forEach((step) => step.splice(0));
    const bars = [
      { patterns: project.patterns[pattern], notes: project.notes[pattern] },
      project.extraBars[pattern][0],
    ];
    bars.forEach((bar, index) => {
      // Each pair of bars has a different kick placement and a small turnaround.
      addHits(bar, 0, index ? [0, 6, 9, 11, 14] : [0, 3, 7, 10, 14]);
      addHits(bar, 1, index && pattern === 3 ? [4, 11, 12] : [4, 12]);
      addHits(bar, 2, [0, 2, 4, 6, 8, 10, 12, 14, ...(index && pattern > 1 ? [15] : [])]);
      if (index && pattern !== 0) addHits(bar, 3, [14]);
      if (pattern === 3 && index) addHits(bar, 5, [11, 14, 15]);
      const root = pattern === 2 ? 58 : 60;
      addNotes(bar, 12, index
        ? [[0,root,91,8],[6,root,72,5],[10,root+3,80,7],[14,root-2,70,4]]
        : [[0,root,100,8],[3,root,64,4],[7,root+7,77,5],[10,root,84,7],[14,root-2,68,4]]);
      addNotes(bar, 13, index
        ? [[0,root,66,12],[7,root-2,57,9],[12,root,70,12]]
        : [[0,root,76,12],[6,root,54,9],[11,root-2,62,9],[14,root+3,51,6]]);
      if (pattern > 0) addNotes(bar, 14, index ? [[10,root+7,40,5]] : [[14,root+3,37,5]]);
    });
  }
  // Intro, groove, variation, turnaround: four different two-bar patterns.
  const arrangement = [0, 0, 1, 1, 1, 2, 1, 3];
  arrangement.forEach((pattern, block) => {
    for (let offset = 0; offset < 2; offset++) {
      const bar = block * 2 + offset;
      project.song[3][bar] = pattern;
      if (block > 0) project.song[0][bar] = pattern;
      if (block >= 2) project.song[1][bar] = pattern;
    }
  });
  project.settings[0].volume = 90;
  project.settings[1].volume = 83;
  project.settings[2].volume = 38;
  project.settings[3].volume = 29;
  project.settings[5].volume = 35;
  project.settings[12].volume = 72;
  project.settings[13].volume = 62;
  project.settings[14].volume = 34;
  return project;
}
