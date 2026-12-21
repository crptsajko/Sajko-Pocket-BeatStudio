import { humanizedHit } from './studio-tools.js';
import { playsHit } from './creative.js?v=studio.1';
import { hitOffsets } from './step-groove.js?v=studio.1';
import { eachEvent, patternLength, songBars, songEndTick, songBlocksForLane, LANES } from './song.js?v=studio.1';
import { rhythmFor, tickTime, noteTicks, TICKS_PER_QUARTER } from './rhythm.js';
import { padLabel } from './banks.js';

export function audioEvents(project, song, visit, honorChance = false) {
  const bars = song ? songBars(project) : patternLength(project, project.active);
  const rhythm = rhythmFor(project);
  const clips = song && project.songCuts ? LANES.map((_, lane) => songBlocksForLane(project, lane)) : undefined;
  for (let bar = 0; bar < bars; bar++) {
    for (const { tick } of rhythm.events) {
      eachEvent(project, song ? bar : -1, 0, (pad, note, groove, cycle) => {
        if (!honorChance || playsHit(note ?? groove, bar, tick, pad, 0, note?.key, cycle ?? 0)) {
          if (honorChance) {
            const hit = humanizedHit(project, pad, note, groove, bar, tick, 0);
            visit(pad, hit.note, bar, tick, hit.groove, hit.shift);
          } else if (groove) visit(pad, note, bar, tick, groove);
          else visit(pad, note, bar, tick);
        }
      }, tick, bar, clips);
    }
  }
  return song ? songEndTick(project) : bars * rhythm.ticks;
}

const ascii = (str) => Array.from(str, (c) => c.charCodeAt(0));
const be = (n, bytes) => Array.from({ length: bytes }, (_, i) => (n >>> ((bytes - i - 1) * 8)) & 255);

export function encodeAiff(channels, rate, bits = 16) {
  const bytes = bits === 24 ? 3 : 2;
  const frames = channels[0].length;
  const size = frames * channels.length * bytes;
  const buffer = new ArrayBuffer(54 + size + (size % 2));
  const view = new DataView(buffer);
  const tag = (at, value) => new Uint8Array(buffer, at, 4).set(ascii(value));
  tag(0, 'FORM'); view.setUint32(4, buffer.byteLength - 8); tag(8, 'AIFF'); tag(12, 'COMM');
  view.setUint32(16, 18); view.setUint16(20, channels.length); view.setUint32(22, frames); view.setUint16(26, bytes * 8);
  const exponent = Math.floor(Math.log2(rate));
  view.setUint16(28, 16383 + exponent);
  view.setUint32(30, rate * 2 ** (31 - exponent));
  tag(38, 'SSND'); view.setUint32(42, size + 8);
  const max = 2 ** (bytes * 8 - 1);
  for (let frame = 0, at = 54; frame < frames; frame++) {
    for (const channel of channels) {
      const sample = Math.min(1, Math.max(-1, channel[frame]));
      const pcm = Math.round(sample * (sample < 0 ? max : max - 1));
      if (bytes === 3) view.setInt8(at++, pcm >> 16);
      view.setUint16(at, pcm & 65535); at += 2;
    }
  }
  return buffer;
}

function delta(n) {
  const result = [n & 127];
  while ((n >>>= 7)) result.unshift((n & 127) | 128);
  return result;
}

export function encodeMidi(project, song, getName) {
  const ppq = 480;
  const tracks = new Map();
  const rhythm = rhythmFor(project);
  const duration = audioEvents(project, song, (pad, note, bar, tick, groove, shift) => {
    const time = tickTime(tick, project.bpm, project.swing);
    const key = note ? Math.max(0, Math.min(127, note.key + (note.tune ?? 0))) : (36 + pad % 16);
    const channel = note ? (pad % 15 >= 9 ? pad % 15 + 1 : pad % 15) : 9;
    const velocity = note ? Math.max(1, Math.min(127, Math.round(note.velocity * 1.27))) : (groove?.velocity ?? 100);
    const length = Math.round((note ? (note.oneShot ? 3 : noteTicks(note)) : (groove?.gate ?? Math.min(3, groove?.clipGate ?? 3))) * ppq / TICKS_PER_QUARTER);
    if (!tracks.has(pad)) tracks.set(pad, []);
    for (const offset of hitOffsets(project, tick, groove, note, shift)) {
      const at = Math.round((bar * rhythm.ticks / TICKS_PER_QUARTER + (time + offset) * project.bpm / 60) * ppq);
      tracks.get(pad).push({ at, channel, key, velocity, length });
    }
  }, true) * ppq / TICKS_PER_QUARTER;
  const chunk = (events) => ascii('MTrk').concat(be(events.length, 4), events);
  const [num, den] = rhythm.meter.split('/').map(Number);
  const conductor = chunk([0, 255, 81, 3, ...be(Math.round(60000000 / project.bpm), 3),
    0, 255, 88, 4, num, Math.log2(den), 24, 8, ...delta(duration), 255, 47, 0]);
  const output = [...ascii('MThd'), ...be(6, 4), 0, 1, ...be(tracks.size + 1, 2), ...be(ppq, 2), ...conductor];
  for (const [pad, notes] of [...tracks.entries()].sort((a, b) => a[0] - b[0])) {
    const name = new TextEncoder().encode(padLabel(pad) + ' ' + getName(pad));
    const events = [0, 255, 3, ...delta(name.length), ...name];
    notes.sort((a, b) => a.at - b.at);
    const future = new Map();
    const actions = [];
    for (let i = notes.length - 1; i >= 0; i--) {
      const { at, channel, key, velocity, length } = notes[i];
      const id = channel * 128 + key;
      const end = Math.min(future.get(id) ?? Infinity, at + length);
      if (end > at) actions.push([at, 144 + channel, key, velocity], [end, 128 + channel, key, 0]);
      future.set(id, at);
    }
    actions.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let last = 0;
    for (const [at, ...event] of actions) {
      events.push(...delta(at - last), ...event);
      last = at;
    }
    events.push(...delta(Math.max(0, duration - last)), 255, 47, 0);
    const bytes = chunk(events);
    for (const byte of bytes) output.push(byte);
  }
  return new Uint8Array(output);
}
