import { PAD_COUNT } from './banks.js';

export const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 3, 5, 7, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
export const PITCH_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const noteName = (key) => PITCH_NAMES[key % 12] + (Math.floor(key / 12) - 1);

export function padKeys(root, scale, slot, chord) {
  const degrees = SCALES[scale];
  const pitch = (degree) => 48 + root + 12 * Math.floor(degree / degrees.length) + degrees[degree % degrees.length];
  return (chord ? [slot, slot + 2, slot + 4] : [slot]).map(pitch);
}

export function variation(strength, bar, tick, pad, pass, key) {
  if (!strength) return null;
  const seed = Math.imul(bar + 3, 73856093) ^ Math.imul(tick + 5, 19349663) ^
    Math.imul(pad + 7, 83492791) ^ Math.imul(pass + 11, 1597334677) ^ Math.imul(key, 2654435761);
  const unit = (value) => ((Math.imul(value ^ (value >>> 15), 0x85ebca6b) >>> 0) / 0xffffffff) * 2 - 1;
  return { velocity: unit(seed) * strength * .22, seconds: unit(~seed) * strength * .00018 };
}

export function humanizedHit(project, pad, note, groove, bar, tick, pass) {
  const change = variation(project.tools?.human?.[pad], bar, tick, pad, pass, note?.key ?? 60);
  if (!change) return { note, groove, shift: 0 };
  const velocity = Math.max(1, Math.min(100, Math.round((note?.velocity ?? groove?.velocity ?? 100) + change.velocity)));
  return { note: note ? { ...note, velocity } : note, groove: note ? groove : { ...groove, velocity }, shift: change.seconds };
}

export function songAutomation(project, tick) {
  const lanes = project.tools?.automation;
  if (!lanes || !Object.values(lanes).some((points) => points.length)) return;
  return Object.fromEntries(Object.entries(lanes).filter(([, points]) => points.length).map(([key, points]) =>
    [key, automationValue(points, tick, AUTOMATION[key])]));
}

export const AUTOMATION = { volume: 100, filter: 100, reverb: 0 };
export function automationValue(points, tick, fallback) {
  if (!points?.length || tick < points[0][0]) return fallback;
  let i = points.findIndex(([position]) => position > tick);
  if (i < 0) return points.at(-1)[1];
  const [from, a] = points[i - 1], [to, b] = points[i];
  return a + (b - a) * (tick - from) / (to - from);
}

const integer = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
const map = (o) => o && typeof o === 'object' && !Array.isArray(o);
const boundedMap = (o, max, read) => map(o) && Object.entries(o).every(([k,v]) =>
  /^(0|[1-9]\d?)$/.test(k) && +k < max && read(v));
const scene = (s) => map(s) && integer(s.pattern, 0, 7) && typeof s.name === 'string' && s.name.length <= 28 &&
  Array.isArray(s.pads) && s.pads.length <= PAD_COUNT && s.pads.every((p) => integer(p, 0, PAD_COUNT - 1));

export function validStudioTools(t, bars) {
  if (!map(t)) return false;
  return (t.keys === undefined || map(t.keys) && integer(t.keys.root, 0, 11) && Object.hasOwn(SCALES, t.keys.scale)) &&
    (t.human === undefined || boundedMap(t.human, PAD_COUNT, (n) => integer(n, 0, 100))) &&
    (t.scenes === undefined || boundedMap(t.scenes, 4, scene)) &&
    (t.sceneSong === undefined || boundedMap(t.sceneSong, bars, (s) => scene(s) && integer(s.part, 0, bars - 1))) &&
    (t.duck === undefined || map(t.duck) && integer(t.duck.source, 0, PAD_COUNT - 1) && integer(t.duck.target, 0, PAD_COUNT - 1) &&
      t.duck.source !== t.duck.target && integer(t.duck.amount, 0, 100) && integer(t.duck.release, 40, 800)) &&
    (t.automation === undefined || map(t.automation) && Object.entries(t.automation).every(([key, points]) =>
      Object.hasOwn(AUTOMATION, key) && Array.isArray(points) && points.length <= 512 &&
      points.every((point, i) => Array.isArray(point) && point.length === 2 && integer(point[0], 0, bars * 60 - 1) &&
        integer(point[1], 0, 100) && (!i || point[0] > points[i - 1][0]))));
}
