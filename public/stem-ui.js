import { encodeWav } from './audio.js?v=0.11.0';
import { createFileTarget } from './file-ui.js?v=sajko.1';
import { zipTracks } from './track-zip.js';

const RATE = 44100;

export async function stemInput(sample, trim, mono) {
  const seconds = (trim.end - trim.start) * sample.channels[0].length / sample.rate;
  if (seconds < .15 || seconds > 30) throw new Error('Trim the sample to between 0.15 and 30 seconds.');
  const length = Math.max(1, Math.round(seconds * RATE));
  const context = new OfflineAudioContext(2, length, RATE);
  const native = context.createBuffer(sample.channels.length, sample.channels[0].length, sample.rate);
  sample.channels.forEach((channel, i) => native.copyToChannel(channel, i));
  const source = context.createBufferSource();
  source.buffer = native;
  source.connect(context.destination);
  source.start(0, trim.start * native.duration, seconds);
  const result = await context.startRendering();
  const left = result.getChannelData(0);
  const right = result.getChannelData(1);
  if (mono) return { left: left.map((value, i) => (value + right[i]) / 2), mono };
  return { left, right, mono };
}

export function connectStems({ onOpen, $, getSample, getPad, getTrim, preview, install, emptyPads }) {
  const dialog = $('stem-dialog');
  const run = $('stem-run');
  const cancel = $('stem-cancel');
  const assign = $('stem-assign');
  const progress = $('stem-progress');
  const status = $('stem-status');
  const results = $('stem-results');
  const exportButton = $('stem-export');
  const out = createFileTarget(dialog, $('stem-download'), $('stem-native'));
  let worker;
  let generation = 0;
  let source;
  let stems = [];
  let voice;
  let previewId = 0;

  function stopPreview() { previewId++; voice?.release(); voice = undefined; }
  function stop(message = '') {
    generation++;
    worker?.terminate();
    worker = undefined;
    cancel.disabled = true;
    run.disabled = false;
    progress.hidden = true;
    status.textContent = message;
  }
  function show(samples) {
    stems = samples;
    assign.disabled = exportButton.disabled = samples.length !== 4;
    out.clear();
    results.replaceChildren(...samples.map((sample) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'secondary'; button.textContent = '▶ ' + sample.name;
      button.addEventListener('click', async () => {
        stopPreview();
        const id = previewId;
        try {
          const next = await preview(sample);
          if (id !== previewId) next?.release();
          else voice = next;
        } catch (error) { status.textContent = error.message; }
      });
      return button;
    }));
  }
  $('stem-open').addEventListener('click', () => {
    const sample = getSample(getPad());
    if (!sample) return;
    source = { sample, pad: getPad(), trim: { ...getTrim() } };
    show([]);
    status.textContent = sample.name + ' · up to 30 seconds of the selected trim.';
    onOpen?.();
    dialog.showModal();
  });
  dialog.addEventListener('close', () => { stop(); stopPreview(); show([]); source = null; });
  cancel.addEventListener('click', () => stop('Separation cancelled.'));
  assign.addEventListener('click', () => {
    const pads = emptyPads(source.pad).slice(0, 4);
    if (pads.length < 4) { status.textContent = 'Free four pads before assigning. Existing sounds will not be replaced.'; return; }
    install(stems.map((sample, i) => ({ pad: pads[i], sample })));
    dialog.close();
  });
  exportButton.addEventListener('click', () => {
    if (stems.length !== 4) return;
    try {
      const names = ['drums', 'bass', 'vocals', 'other'];
      const audio = stems.map((stem, i) => ({
        name: names[i] + '.wav', buffer: encodeWav(stem.channels, stem.rate, 24),
      }));
      out.set(zipTracks(audio), 'SAJKO-stems.zip', 'zip');
      status.textContent = 'Four 24-bit stem WAVs are ready to save.';
    } catch (error) { status.textContent = error.message || 'Could not prepare the stem WAVs.'; }
  });
  run.addEventListener('click', async () => {
    stopPreview(); show([]);
    const current = ++generation;
    run.disabled = true;
    cancel.disabled = false;
    progress.hidden = false;
    progress.value = 0;
    status.textContent = 'Preparing selected audio…';
    try {
      const input = await stemInput(source.sample, source.trim, $('stem-quality').value === 'mono');
      if (generation !== current) return;
      const portableWorker = globalThis.SajoPortable?.stemWorkerUrl;
      worker = new Worker(portableWorker ?? new URL('./stem-worker.js', location.href), {
        type: portableWorker ? 'classic' : 'module',
      });
      worker.onerror = (event) => { event.preventDefault(); if (generation === current) stop('The separation engine could not start on this device.'); };
      worker.onmessage = ({ data }) => {
        if (generation !== current) return;
        if (data.error) { stop(data.error); return; }
        if (data.stems) {
          const samples = data.stems.map((stem) => ({ ...stem, name: (source.sample.name.slice(0, 46) + ' · ' + stem.name), source: source.sample.source }));
          stop('Four stems are ready. Preview them or send them to empty pads.');
          show(samples);
        } else {
          progress.value = data.progress;
          status.textContent = data.status;
        }
      };
      worker.postMessage(input, [input.left.buffer, ...(input.right ? [input.right.buffer] : [])]);
    } catch (error) { if (generation === current) stop(error.message); }
  });
}
