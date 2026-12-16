export const EQ_TYPES = ['highpass', 'lowshelf', 'peaking', 'notch', 'highshelf', 'lowpass'];
export const EQ_LABELS = ['Low cut', 'Low shelf', 'Bell', 'Notch', 'High shelf', 'High cut'];
export const EQ_BANDS = 8;
export const eqHasGain = (type) => ['lowshelf', 'peaking', 'highshelf'].includes(type);
export const eqHasQ = (type) => !['lowshelf', 'highshelf'].includes(type);
export const eqHasSlope = (type) => type === 'highpass' || type === 'lowpass';
export const eqBands = (fx) => fx.eqBands ?? [
  [30, 'highpass'], [180, 'lowshelf', fx.eqLow], [400, 'peaking'],
  [1000, 'peaking', fx.eqMid], [2500, 'peaking'], [5000, 'highshelf', fx.eqHigh],
  [8500, 'peaking'], [17000, 'lowpass'],
].map(([frequency, type, gain]) => ({ frequency, type, gain: gain ?? 0, q: 1, slope: 12, enabled: Boolean(gain) }));
export const bandActive = (band) => band.enabled && (!eqHasGain(band.type) || band.gain !== 0);
export function setBandNode(node, band, sampleRate, set = (target, value) => { target.value = value; }, stage = 0) {
  if (!bandActive(band) || (stage === 1 && (!eqHasSlope(band.type) || band.slope !== 24))) {
    node.type = 'peaking';
    set(node.gain, 0);
    return;
  }
  node.type = band.type;
  set(node.frequency, Math.min(band.frequency, sampleRate * .49));
  set(node.Q, eqHasSlope(band.type) ? 20 * Math.log10(band.q) : band.q);
  set(node.gain, band.gain);
}
