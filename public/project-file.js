import { validStudioTools } from './studio-tools.js';
import { PATTERN_COUNT, validHitOptions, validLayerPads, loopSliceDetails } from './creative.js?v=studio.1';
import { validStepGroove, validRecordDelay } from './step-groove.js?v=studio.1';
import { readCutSource } from './linked-cuts.js';
import { PAD_COUNT } from './banks.js';
import { kits } from './kits.js?v=sajko.1';
import { BARS, LANES, PATTERN_BARS } from './song.js?v=studio.1';
import { PAD_PLAY_MODES } from './live-pads.js';
import { MAX_NOTE_TICKS, MAX_STRAIGHT_STEPS, MAX_TRIPLET_STEPS } from './rhythm.js';
import { SATURATION_SHAPES } from './mix.js?v=studio.1';
import { EQ_BANDS, EQ_TYPES } from './eq.js';
import { ADVANCED_FX, FILTER_TYPES, FX_CONTROLS, FX_SELECTS } from './fx-options.js';

export const MAX_PROJECT_FILE = 64 * 1024 * 1024;
const DRAFT_ASSET = -1;
const MAX_HEADER = 2 * 1024 * 1024;
const MAGIC = [83, 65, 74, 79];
const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const between = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const integer = (value, min, max) => Number.isInteger(value) && between(value, min, max);
const optional = (value, check) => value === undefined || check(value);
const bool = (value) => typeof value === 'boolean';
const text = (value, max) => typeof value === 'string' && value.length <= max;
const sized = (value, count, check) => Array.isArray(value) && value.length === count && value.every(check);
const bankKits = new Set(['empty', ...kits.map(({ id }) => id)]);
const scopes = new Set(['off', 'glue', 'punch', 'smooth', 'tight', 'custom']);
const compressors = { threshold: [-60, 0], ratio: [1, 20], knee: [0, 40], attack: [0, 250], release: [1, 1000], makeup: [-12, 18] };
const fxNumbers = {
  saturation: [0, 100], satBias: [-50, 50], satMix: [0, 100], delayMix: [0, 100],
  delayTime: [40, 900], delayFeedback: [0, 72], delayTone: [500, 16000], reverbMix: [0, 100], reverbTail: [100, 3000], reverbPre: [0, 150],
  eqLow: [-12, 12], eqMid: [-12, 12], eqHigh: [-12, 12],
  filterMix: [0, 100], filterFrequency: [80, 16000], filterQ: [.1, 12],
  crushMix: [0, 100], crushBits: [4, 16], chorusMix: [0, 100], chorusRate: [.1, 5], chorusDepth: [0, 10],
  phaserMix: [0, 100], phaserRate: [.1, 5], phaserDepth: [0, 100], tremoloDepth: [0, 100], tremoloRate: [.1, 12],
  limiterThreshold: [-24, 0], limiterRelease: [20, 500],
};

const advancedNumbers = Object.values(FX_CONTROLS).flat();
const advancedSelects = Object.values(FX_SELECTS).flat();
const effectNames = ['eq', 'filter', 'bitcrusher', 'compressor', 'saturation', 'chorus', 'phaser', 'tremolo', 'delay', 'reverb', 'limiter'];
const validBand = (band) => object(band) && EQ_TYPES.includes(band.type) &&
  between(band.frequency, 20, 20000) && between(band.gain, -18, 18) &&
  between(band.q, .1, 18) && [12, 24].includes(band.slope) && bool(band.enabled);
function validFx(fx) {
  return object(fx) && optional(fx.compressor, (name) => scopes.has(name)) &&
    optional(fx.reverb, (name) => ['room', 'hall', 'plate'].includes(name)) &&
    optional(fx.satShape, (name) => SATURATION_SHAPES.includes(name)) &&
    optional(fx.filterType, (name) => FILTER_TYPES.includes(name)) &&
    optional(fx.eqBands, (bands) => sized(bands, EQ_BANDS, validBand)) &&
    optional(fx.bypassed, (map) => object(map) && Object.entries(map).every(([key, value]) => effectNames.includes(key) && bool(value))) &&
    optional(fx.filterSlope, (n) => [12, 24].includes(n)) &&
    advancedNumbers.every(([key, , min, max]) => optional(fx[key], (n) => between(n, min, max))) &&
    advancedSelects.every(([key, , values]) => optional(fx[key], (v) => values.some(([id]) => id === v))) &&
    optional(fx.crushBits, (n) => integer(n, 4, 16)) && optional(fx.limiterOn, (n) => n === 0 || n === 1) &&
    optional(fx.comp, (comp) => object(comp) && Object.entries(compressors).every(([key, [min, max]]) => optional(comp[key], (n) => between(n, min, max)))) &&
    Object.entries(fxNumbers).every(([key, [min, max]]) => optional(fx[key], (n) => between(n, min, max)));
}

function note(value, extended, creative) {
  return object(value) && (!creative || validHitOptions(value) && optional(value.repeats, (n) => integer(n, 1, 4))) && integer(value.pad, 0, PAD_COUNT - 1) && integer(value.key, 0, 127) &&
    between(value.velocity, 1, 100) && optional(value.delay, validRecordDelay) && optional(value.oneShot, bool) && optional(value.sliceRoll, bool) && optional(value.loop, (loop) => extended && bool(loop)) &&
    (value.ticks === undefined ? integer(value.length, 1, 64) : integer(value.ticks, 1, extended ? MAX_NOTE_TICKS : 64));
}

function pad(value) {
  return object(value) && between(value.volume, 0, 100) && between(value.pan, -100, 100) && between(value.pitch, -24, 24) &&
    between(value.start, 0, 1) && between(value.end, 0, 1) && value.start < value.end &&
    ['mute', 'solo', 'reverse', 'loop'].every((key) => optional(value[key], bool)) &&
    optional(value.playMode, (mode) => Object.hasOwn(PAD_PLAY_MODES, mode)) &&
    optional(value.choke, (key) => ['', 'A', 'B', 'C', 'D'].includes(key)) &&
    optional(value.fitBeats, (n) => [0, 1, 2, 4, 8].includes(n)) &&
    optional(value.layers, validLayerPads) && optional(value.layerMode, (mode) => ['round', 'velocity'].includes(mode));
}

const isSlot = (key) => /^(0|[1-9]\d?)$/.test(key) && Number(key) < PAD_COUNT;

function validProject(data, version) {
  const extended = version >= 6;
  const creative = version >= 7;
  const count = creative && data?.patterns?.length === PATTERN_COUNT ? PATTERN_COUNT : 4;
  const validNote = (value) => note(value, extended, creative);
  const noteRow = (row, steps) => sized(row, steps, (step) => Array.isArray(step) && step.length <= PAD_COUNT * 128 && step.every(validNote));
  const validNotes = (rows, steps) => sized(rows, count, (row) => sized(row, steps,
    (step) => Array.isArray(step) && step.length <= PAD_COUNT * 128 && step.every(validNote)));
  const hits = (rows) => sized(rows, count, (row) => sized(row, PAD_COUNT, (mask) => integer(mask, 0, 1048575)));
  const bar = (value) => object(value) &&
    ['patterns', 'tripletPatterns'].every((field) => sized(value[field], PAD_COUNT, (mask) => integer(mask, 0, 1048575))) &&
    noteRow(value.notes, MAX_STRAIGHT_STEPS) && noteRow(value.tripletNotes, MAX_TRIPLET_STEPS);
  return object(data) && optional(data.tools, (tools) => version >= 8 && validStudioTools(tools, BARS)) && !Object.hasOwn(data, 'samples') && !Object.hasOwn(data, 'draft') && text(data.name, 120) && between(data.bpm, 40, 240) &&
    between(data.swing, 0, 75) && between(data.master, 0, 100) && bool(data.metronome) &&
    integer(data.active, 0, count - 1) && integer(data.bank, 0, 3) && sized(data.kits, 4, (kit) => bankKits.has(kit)) &&
    sized(data.settings, PAD_COUNT, pad) && hits(data.patterns) && hits(data.tripletPatterns) &&
    validNotes(data.notes, MAX_STRAIGHT_STEPS) && validNotes(data.tripletNotes, MAX_TRIPLET_STEPS) &&
    sized(data.song, LANES.length, (lane) => Array.isArray(lane) && (lane.length === 8 || lane.length === 32 || (extended && lane.length === BARS)) &&
      lane.every((pattern) => integer(pattern, -1, count - 1))) &&
    optional(data.padClearNoConfirm, bool) && optional(data.stepGroove, (values) => validStepGroove(values, extended, count)) &&
    optional(data.patternLengths, (lengths) => sized(lengths, count, (length) => extended ? integer(length, 1, PATTERN_BARS) : [1, 2, 4].includes(length))) &&
    optional(data.extraBars, (bars) => sized(bars, count, (items) => Array.isArray(items) && items.length >= 3 && items.length <= (extended ? PATTERN_BARS - 1 : 3) && items.every(bar))) &&
    optional(data.rowBars, (rows) => creative && object(rows) && Object.entries(rows).every(([key, value]) => {
      const [pattern, pad] = key.split(':').map(Number);
      return /^[0-7]:(0|[1-9]\d?)$/.test(key) && pattern < count && pad < PAD_COUNT && integer(value, 1, PATTERN_BARS);
    })) &&
    optional(data.songCuts, (cuts) => creative && object(cuts) && Object.entries(cuts).every(([key, value]) => {
      const [lane, bar] = key.split(':').map(Number);
      return /^(0|[1-9]\d?):(0|[1-9]\d?)$/.test(key) && lane < LANES.length && bar < BARS &&
        data.song[lane][bar] >= 0 && integer(value, 1, BARS * 5);
    })) &&
    optional(data.xyAutomation, (values) => creative && object(values) && Object.entries(values).every(([key, point]) =>
      /^[0-7]:(0|[1-9]\d?):(0|[1-9]\d?)$/.test(key) && sized(point, 2, (n) => integer(n, 0, 100)))) &&
    optional(data.meter, (value) => ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8'].includes(value)) &&
    optional(data.grid, (value) => ['straight', 'triplet'].includes(value)) &&
    optional(data.countIn, (n) => integer(n, 0, 2)) && optional(data.clickVolume, (n) => between(n, 0, 100)) &&
    optional(data.mix, (mix) => object(mix) && validFx(mix.master) && object(mix.pads) &&
      Object.entries(mix.pads).every(([key, fx]) => isSlot(key) && validFx(fx)));
}

function sliceDetails(slice) {
  if (object(slice) && typeof slice.group === 'string' && /^[a-z0-9-]{1,80}$/i.test(slice.group) &&
    integer(slice.index, 0, 31) && text(slice.name, 400)) {
    return { group: slice.group, index: slice.index, name: slice.name };
  }
}

function sourceDetails(source) {
  if (!object(source) || !text(source.url, 4000) || !text(source.license, 400)) return;
  try {
    const url = new URL(source.url);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
      const creator = text(source.creator, 200) && source.creator.trim();
      return { url: url.href, license: source.license, ...(creator && { creator }) };
    }
  } catch { /* An invalid source URL isn't restored as a link. */ }
}

const bad = () => new Error('That file is not a valid SAJKO Pocket BeatStudio project, or uses a newer format.');
function channelBytes(channel) {
  if (littleEndian) return new Uint8Array(channel.buffer, channel.byteOffset, channel.byteLength);
  const view = new DataView(new ArrayBuffer(channel.byteLength));
  channel.forEach((value, index) => view.setFloat32(index * 4, value, true));
  return new Uint8Array(view.buffer);
}

const newerFxFields = ['eqLow', 'eqMid', 'eqHigh', 'filterMix', 'filterFrequency', 'filterQ', 'filterType',
  'crushMix', 'crushBits', 'chorusMix', 'chorusRate', 'chorusDepth', 'phaserMix', 'phaserRate', 'phaserDepth',
  'tremoloDepth', 'tremoloRate', 'limiterOn', 'limiterThreshold', 'limiterRelease'];
function needsProFxVersion(project) {
  const mix = project.mix;
  if (!mix) return false;
  return [mix.master, ...Object.values(mix.pads ?? {})].some((fx) => fx &&
    (fx.eqBands || fx.bypassed || ['notch', 'allpass'].includes(fx.filterType) ||
      Object.keys(ADVANCED_FX).some((field) => fx[field] !== undefined)));
}
function needsFxVersion(project) {
  const mix = project.mix;
  if (!mix) return false;
  return [mix.master, ...Object.values(mix.pads ?? {})].some((fx) =>
    fx && newerFxFields.some((field) => Object.hasOwn(fx, field)));
}

export function writeProjectFile(project) {
  const { samples, draft, ...data } = project;
  const entries = [];
  const parts = [];
  let length = 0;
  for (const [key, sample] of Object.entries({ ...samples, ...(draft && { [DRAFT_ASSET]: draft.sample }) })) {
    const { name, rate, channels, source, empty } = sample;
    const frames = channels[0].length;
    for (const channel of channels) {
      length += channel.byteLength;
      if (length > MAX_PROJECT_FILE) throw new Error('This project is too large for a portable file (64 MB limit).');
      parts.push(channelBytes(channel));
    }
    entries.push({ pad: Number(key), name, rate, frames, channels: channels.length, source: sourceDetails(source), slice: sliceDetails(sample.slice), cutSource: readCutSource(sample.cutSource, frames / rate), loopSlices: loopSliceDetails(sample.loopSlices), ...(between(sample.bpm, 20, 480) && { bpm: sample.bpm }), ...(empty === true && { empty: true }),
      ...(Number(key) === DRAFT_ASSET && { settings: draft.settings }) });
  }
  const studioTools = Boolean(data.tools) || Object.values(data.stepGroove ?? {}).some((g) => g.every || g.cycle) ||
    [...(data.notes ?? []), ...(data.tripletNotes ?? []), ...(data.extraBars ?? []).flatMap((bars) =>
      bars.flatMap((bar) => [bar.notes, bar.tripletNotes]))].some((rows) => rows.some((row) => row.some((n) => n.every || n.cycle)));
  const creative = studioTools || data.patterns.length > 4 || data.rowBars || data.songCuts || data.xyAutomation ||
    data.settings.some((pad) => pad.layers?.length) || entries.some((entry) => entry.loopSlices) ||
    Object.values(data.stepGroove ?? {}).some((groove) => ['chance', 'tune', 'pan', 'cutoff', 'sliceIndex'].some((key) => groove[key] !== undefined)) ||
    [...(data.notes ?? []), ...(data.tripletNotes ?? []),
      ...(data.extraBars ?? []).flatMap((bars) => bars.flatMap((bar) => [bar.notes, bar.tripletNotes]))]
      .some((rows) => rows.some((row) => row.some((note) => ['chance', 'tune', 'pan', 'cutoff', 'sliceIndex', 'repeats'].some((key) => note[key] !== undefined))));
  const extended = creative || data.patternLengths?.some((bars) => ![1, 2, 4].includes(bars)) ||
    data.extraBars?.some((bars) => bars.length > 3) ||
    data.song?.some((lane) => lane.slice(32).some((clip) => clip >= 0)) ||
    Object.values(data.stepGroove ?? {}).some((groove) => groove.gate !== undefined || groove.loop !== undefined) ||
    [...(data.notes ?? []), ...(data.tripletNotes ?? []),
      ...(data.extraBars ?? []).flatMap((bars) => bars.flatMap((bar) => [bar.notes, bar.tripletNotes]))]
      .some((rows) => rows.some((row) => row.some((note) => note.ticks > 64 || note.loop !== undefined)));
  if (!extended && data.song) data.song = data.song.map((lane) => lane.slice(0, 32));
  const header = new TextEncoder().encode(JSON.stringify({ data, entries }));
  const padded = Math.ceil(header.length / 4) * 4;
  if (header.length > MAX_HEADER || 12 + padded + length > MAX_PROJECT_FILE) {
    throw new Error('This project is too large for a portable file (64 MB limit).');
  }
  const prefix = new Uint8Array(12 + padded);
  prefix.set([...MAGIC, studioTools ? 8 : creative ? 7 : extended ? 6 : draft ? 5 : needsProFxVersion(project) ? 4 : needsFxVersion(project) ? 3 : project.patternLengths || project.extraBars || project.song?.some((lane) => lane.length > 8) ? 2 : 1, 0, 0, 0]);
  new DataView(prefix.buffer).setUint32(8, header.length, true);
  prefix.set(header, 12);
  return new Blob([prefix, ...parts], { type: 'application/octet-stream' });
}

export function readProjectFile(buffer) {
  if (buffer.byteLength < 12 || buffer.byteLength > MAX_PROJECT_FILE) throw bad();
  const view = new DataView(buffer);
  if (!MAGIC.every((value, index) => view.getUint8(index) === value) ||
      ![1, 2, 3, 4, 5, 6, 7, 8].includes(view.getUint8(4)) || [5, 6, 7].some((index) => view.getUint8(index) !== 0)) throw bad();
  const length = view.getUint32(8, true);
  let offset = 12 + Math.ceil(length / 4) * 4;
  if (length > MAX_HEADER || offset > buffer.byteLength) throw bad();
  let meta;
  try { meta = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, 12, length))); }
  catch { throw bad(); }
  const version = view.getUint8(4);
  const hasDraft = version >= 5;
  if (!object(meta) || !validProject(meta.data, version) || !Array.isArray(meta.entries) || meta.entries.length > PAD_COUNT + Number(hasDraft)) throw bad();
  const samples = {};
  let draft;
  for (const entry of meta.entries) {
    const isDraft = entry?.pad === DRAFT_ASSET;
    if (!object(entry) || (isDraft ? !hasDraft || draft || !pad(entry.settings) : !integer(entry.pad, 0, PAD_COUNT - 1) || samples[entry.pad]) || !text(entry.name, 400) ||
      !optional(entry.empty, bool) || (isDraft && entry.empty === true) || !integer(entry.rate, 8000, 192000) || !integer(entry.frames, 1, entry.rate * 60) || !integer(entry.channels, 1, 2) ||
      offset + entry.frames * entry.channels * 4 > buffer.byteLength) throw bad();
    const channels = [];
    for (let ch = 0; ch < entry.channels; ch++) {
      // IndexedDB stores backing buffers. Keep each channel independent of the full archive.
      const channel = littleEndian ? new Float32Array(buffer, offset, entry.frames).slice() :
        Float32Array.from({ length: entry.frames }, (_, i) => view.getFloat32(offset + i * 4, true));
      if (!channel.every((value) => between(value, -16, 16))) throw bad();
      channels.push(channel);
      offset += entry.frames * 4;
    }
    const source = sourceDetails(entry.source);
    const slice = sliceDetails(entry.slice);
    const cutSource = readCutSource(entry.cutSource, entry.frames / entry.rate);
    const loopSlices = version >= 7 && loopSliceDetails(entry.loopSlices);
    if (entry.loopSlices !== undefined && !loopSlices) throw bad();
    const sample = { ...(loopSlices && { loopSlices }), name: entry.name, rate: entry.rate, channels, ...(entry.empty === true && { empty: true }), ...(source && { source }), ...(slice && { slice }), ...(cutSource && { cutSource }), ...(between(entry.bpm, 20, 480) && { bpm: entry.bpm }) };
    if (isDraft) draft = { sample, settings: entry.settings };
    else samples[entry.pad] = sample;
  }
  if (offset !== buffer.byteLength || (version === 5 && !draft)) throw bad();
  const song = meta.data.song.map((lane) => lane.length === 32 ? [...lane, ...Array(BARS - 32).fill(-1)] : lane);
  return { ...meta.data, song, samples, ...(draft && { draft }) };
}
