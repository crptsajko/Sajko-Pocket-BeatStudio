import { DemucsProcessor } from './vendor/demucs-web/processor.js';

const modelUrl = 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/92e33df61cfc9eb820272aaa62d2ef6dcf4d950d/htdemucs_embedded.onnx';
const modelSize = 180534758;
const integrity = 'e5e425c17683f163a472462eb5f5a4ffcd11c31858d57fbd0833b012d8b88077';
const runtime = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const report = (progress, status) => postMessage({ progress, status });

async function model() {
  let cache;
  try { cache = await caches.open('sajo-demucs-model-v1'); } catch { /* optional cache */ }
  const cached = await cache?.match(modelUrl).catch(() => null);
  const response = cached ?? await fetch(modelUrl, { credentials: 'omit' });
  if (!response.ok) throw new Error('Model download failed (' + response.status + ').');
  const reader = response.body.getReader();
  const bytes = new Uint8Array(modelSize);
  let n = 0;
  let lastUpdate = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes.set(value, n);
    n += value.byteLength;
    if (performance.now() - lastUpdate > 200) {
      report(.55 * n / modelSize, 'Loading model · ' + Math.floor(100 * n / modelSize) + '%');
      lastUpdate = performance.now();
    }
  }
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (n !== modelSize || hash !== integrity) {
    if (cached) await cache.delete(modelUrl);
    throw new Error('Model integrity check failed. Retry with a stable connection.');
  }
  if (cache && !cached) await cache.put(modelUrl, new Response(bytes)).catch(() => {});
  return bytes.buffer;
}

self.onmessage = async ({ data: { left, right, mono } }) => {
  let processor;
  try {
    const [ort, weights] = await Promise.all([import(runtime + 'ort.wasm.min.mjs'), model()]);
    ort.env.wasm.wasmPaths = runtime;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(3, navigator.hardwareConcurrency || 1) : 1;
    ort.env.wasm.proxy = false;
    report(.58, 'Starting separation engine…');
    processor = new DemucsProcessor({ ort, sessionOptions: { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' },
      onProgress: ({ progress, currentSegment, totalSegments }) =>
        report(.6 + .39 * progress, 'Separating audio · ' + currentSegment + ' / ' + totalSegments) });
    await processor.loadModel(weights);
    const separated = await processor.separate(left, right ?? left);
    const stems = ['drums', 'bass', 'vocals', 'other'].map((name) => {
      const pair = separated[name];
      const channels = mono ? [pair.left.map((sample, i) => (sample + pair.right[i]) / 2)] : [pair.left, pair.right];
      if (channels.some((channel) => channel.some((sample) => !Number.isFinite(sample)))) throw new Error('The model returned invalid audio.');
      return { name, channels, rate: 44100 };
    });
    postMessage({ stems }, stems.flatMap((stem) => stem.channels.map((channel) => channel.buffer)));
  } catch (error) {
    postMessage({ error: error.message || 'Separation failed.' });
  } finally {
    await processor?.session?.release();
  }
};
