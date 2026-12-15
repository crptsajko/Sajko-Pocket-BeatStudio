export function stereoMetrics(left, right) {
  let peakL = 0, peakR = 0, leftEnergy = 0, rightEnergy = 0, cross = 0;
  for (let i = 0; i < left.length; i++) {
    const l = left[i], r = right[i];
    peakL = Math.max(peakL, Math.abs(l));
    peakR = Math.max(peakR, Math.abs(r));
    leftEnergy += l * l;
    rightEnergy += r * r;
    cross += l * r;
  }
  const weight = Math.sqrt(leftEnergy * rightEnergy);
  return { peakL, peakR, correlation: weight > 1e-8 ? Math.max(-1, Math.min(1, cross / weight)) : null };
}

export function connectMixAnalyzer({ $, transport }) {
  const panel = $('mix-analysis');
  const canvas = $('spectrum');
  const drawing = canvas.getContext('2d');
  const STEREO_SAMPLES = 1024;
  const left = new Float32Array(STEREO_SAMPLES);
  const right = new Float32Array(STEREO_SAMPLES);
  const spectrum = new Float32Array(STEREO_SAMPLES);
  let frame;
  let last = -Infinity;
  let tap;
  let active = false;
  const db = (value) => value > .0001 ? (20 * Math.log10(value)).toFixed(1) + ' dBFS' : '−∞ dBFS';

  function disconnect() {
    if (!tap) return;
    tap.output.disconnect(tap.analyser);
    tap.output.disconnect(tap.stereoInput);
    tap.stereoInput.disconnect();
    tap.sides.disconnect();
    tap = undefined;
  }
  function draw(time) {
    frame = requestAnimationFrame(draw);
    if (time - last < 65) return;
    last = time;
    const output = transport.monitorOutput();
    if (tap?.output !== output?.node) disconnect();
    if (!output) { drawing.clearRect(0, 0, canvas.width, canvas.height); return; }
    const { node, context } = output;
    if (!tap) {
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      const sides = context.createChannelSplitter(2);
      const stereoInput = context.createGain();
      stereoInput.channelCount = 2;
      stereoInput.channelCountMode = 'explicit';
      const channels = [context.createAnalyser(), context.createAnalyser()];
      channels.forEach((item, index) => {
        item.fftSize = STEREO_SAMPLES;
        sides.connect(item, index);
      });
      node.connect(analyser);
      node.connect(stereoInput).connect(sides);
      tap = { output: node, analyser, stereoInput, sides, channels };
    }
    tap.analyser.getFloatFrequencyData(spectrum);
    tap.channels[0].getFloatTimeDomainData(left);
    tap.channels[1].getFloatTimeDomainData(right);
    const { peakL, peakR, correlation } = stereoMetrics(left, right);
    $('spectrum-left').value = db(peakL);
    $('spectrum-right').value = db(peakR);
    $('spectrum-phase').value = correlation === null ? '—' : correlation.toFixed(2);
    const { width, height } = canvas;
    const styles = getComputedStyle(canvas);
    const ink = styles.getPropertyValue('--scope-trace').trim();
    drawing.clearRect(0, 0, width, height);
    drawing.fillStyle = ink;
    const bands = 64;
    const maxHz = Math.min(20000, context.sampleRate / 2);
    const bin = (i) => Math.min(spectrum.length, Math.floor(30 * (maxHz / 30) ** (i / bands) * 2048 / context.sampleRate));
    for (let i = 0; i < bands; i++) {
      let level = -100;
      for (let j = bin(i); j < Math.min(spectrum.length, Math.max(bin(i) + 1, bin(i + 1))); j++) level = Math.max(level, spectrum[j]);
      const size = Math.min(1, Math.max(0, (level + 90) / 90)) * height;
      drawing.fillRect(i * width / bands, height - size, width / bands - 2, size);
    }
  }

  function sync() {
    if (active && panel.open) {
      if (frame === undefined) frame = requestAnimationFrame(draw);
    } else {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      disconnect();
    }
  }
  panel.addEventListener('toggle', sync);
  return (enabled) => { active = enabled; sync(); };
}
