import { demoPianoPcm } from './demo-sample-data.js?v=chops.1';
import { starterProject, BUILTIN_SOURCE } from './audio.js?v=credits.1';
import { upgradeProject } from './song.js';

const rate = 22050;

// The bass is synthesized; piano chops are credited in demo-sample-data.js.
function instrument(name, seconds, voice) {
  const data = new Float32Array(Math.round(rate * seconds));
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    const end = Math.min(1, (data.length - i) / (rate * .035));
    data[i] = voice(t) * end;
  }
  return { name, rate, channels: [data], source: { ...BUILTIN_SOURCE } };
}

function demoInstruments() {
  const tau = 2 * Math.PI;
  const bass = instrument('Noir sub', 1.15, (t) => {
    const envelope = Math.min(1, t * 90) * Math.exp(-t * 3);
    return envelope * (.65 * Math.sin(tau * 82.407 * t) + .13 * Math.sin(tau * 164.814 * t));
  });
  const source = { url: 'https://freesound.org/people/deadrobotmusic/sounds/572574/', license: 'CC0 1.0', creator: 'deadrobotmusic' };
  const chops = demoPianoPcm.map((encoded, index) => {
    const bytes = atob(encoded);
    const audio = new Float32Array(bytes.length / 2);
    for (let i = 0; i < audio.length; i++) {
      const word = bytes.charCodeAt(i * 2) | bytes.charCodeAt(i * 2 + 1) << 8;
      audio[i] = (word & 0x8000 ? word - 65536 : word) / 32768;
    }
    return { name: 'Nostalgia piano · chop ' + (index + 1), rate, channels: [audio], source: { ...source } };
  });
  return { 8: chops[0], 9: chops[1], 10: chops[2], 11: chops[3], 12: bass };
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
      // Four one-shot chops from the original piano recording, rearranged over the beat.
      addHits(bar, 8, [0]);
      addHits(bar, 9, index ? [5] : [6]);
      addHits(bar, 10, [8]);
      addHits(bar, 11, index ? [13] : [14]);
    });
  }
  // Intro, groove, variation, turnaround: four different two-bar patterns.
  const arrangement = [0, 0, 1, 1, 1, 2, 1, 3];
  arrangement.forEach((pattern, block) => {
    for (let offset = 0; offset < 2; offset++) {
      const bar = block * 2 + offset;
      project.song[2][bar] = pattern;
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
  for (const pad of [8, 9, 10, 11]) {
    project.settings[pad].volume = 72;
    project.settings[pad].choke = 'A';
  }
  return project;
}
