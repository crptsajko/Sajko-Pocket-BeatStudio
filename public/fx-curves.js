import { delayMilliseconds } from './fx-options.js';
import { themeColors } from './appearance.js';
import { ROOMS, compressorControls, compressorCurve, saturationCurve, reverbLength } from './mix.js?v=fx.1';

const extent = { left: 29, top: 8, width: 280, height: 98 };
const size = { width: 320, height: 128 };
const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
const grid = {
  compressor: [['−60', '−45', '−30', '−15', '0 dB'], ['+18', '−21', '−60']],
  saturation: [['−1', '−.5', '0', '.5', '+1'], ['+1', '0', '−1']],
  delay: [['0', '.45', '.9', '1.35', '1.8 s'], ['100%', '50%', '0%']],
  reverb: [['0', '.8', '1.6', '2.4', '3.2 s'], ['100%', '50%', '0%']],
};
const ratioPoint = (comp) => Math.min(0, comp.threshold + 18);
const xPixel = (x) => extent.left + extent.width * x;
const yPixel = (y) => extent.top + extent.height * (1 - y);
const dbX = (x) => (x + 60) / 60;
const dbY = (y) => (y + 60) / 78;

export function connectCurves({ read, write, writeCompressor, sync, tempo }) {
  const graphs = Object.keys(grid).map((key) => {
    const canvas = document.getElementById('curve-' + key);
    const scale = Math.min(4, 2 * (window.devicePixelRatio || 1));
    canvas.width = size.width * scale;
    canvas.height = size.height * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    let drag;
    const pointer = (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width * size.width;
      const y = (event.clientY - rect.top) / rect.height * size.height;
      return { x: clamp((x - extent.left) / extent.width), y: clamp(1 - (y - extent.top) / extent.height) };
    };
    function apply(event, final) {
      const { x, y } = pointer(event);
      const fx = read();
      if (key === 'compressor') {
        const comp = compressorControls(fx);
        if (drag.handle === 'threshold') writeCompressor({ threshold: Math.round((-60 + 60 * x) * 2) / 2 });
        else {
          const knee = comp.knee;
          const input = ratioPoint(comp);
          const delta = input - comp.threshold;
          const kneeDelta = knee && delta < knee / 2 ? (delta + knee / 2) ** 2 / (2 * knee) : delta;
          if (kneeDelta > 0) {
            const output = y * 78 - 60;
            const slope = 1 + (output - input - comp.makeup) / kneeDelta;
            writeCompressor({ ratio: Math.round(10 * clamp(1 / clamp(slope, .05, 1), 1, 20)) / 10 });
          }
        }
      } else if (key === 'saturation') {
        write({ saturation: Math.round(x * 100), satBias: Math.round(y * 100 - 50) });
      } else if (key === 'delay') {
        write({ ...(fx.delaySync === 'free' ? { delayTime: Math.round(clamp(x * 1800, 40, 900)) } : {}), delayFeedback: Math.round(clamp(y * 100, 0, 72)),
          ...(fx.delayMix === 0 ? { delayMix: 25 } : {}) });
      } else {
        const tail = Math.round(clamp(x * 3200, 100, 3000) / 10) * 10;
        drag.tail = tail;
        write({ reverbMix: Math.round(y * 100), ...(final ? { reverbTail: tail } : {}) });
      }
      sync();
    }
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || drag) return;
      event.preventDefault();
      const { x } = pointer(event);
      const comp = compressorControls(read());
      drag = { id: event.pointerId,
        handle: Math.abs(x - dbX(comp.threshold)) <= Math.abs(x - dbX(ratioPoint(comp))) || comp.threshold === 0 ? 'threshold' : 'ratio' };
      canvas.setPointerCapture(event.pointerId);
      apply(event, false);
    });
    canvas.addEventListener('pointermove', (event) => { if (drag?.id === event.pointerId) apply(event, false); });
    canvas.addEventListener('pointerup', (event) => {
      if (drag?.id !== event.pointerId) return;
      apply(event, true);
      drag = undefined;
    });
    canvas.addEventListener('lostpointercapture', () => {
      drag = undefined;
      sync();
    });
    return { key, canvas, ctx, tail: () => drag?.tail };
  });
  let frame;
  function draw() {
    frame = undefined;
    const fx = read();
    const palette = themeColors();
    const guide = palette('scope-grid');
    const trace = palette('scope-trace');
    for (const graph of graphs) {
      const { key, canvas, ctx } = graph;
      if (!canvas.offsetWidth) continue;
      const [axisX, axisY] = grid[key];
      ctx.clearRect(0, 0, size.width, size.height);
      ctx.font = '9px monospace';
      ctx.strokeStyle = guide;
      ctx.fillStyle = palette('scope-ink');
      ctx.lineWidth = 1;
      ctx.beginPath();
      axisX.forEach((mark, i) => {
        const x = xPixel(i / 4);
        ctx.moveTo(x, extent.top);
        ctx.lineTo(x, yPixel(0));
        ctx.textAlign = i === 4 ? 'right' : 'center';
        ctx.fillText(mark, x, 121);
      });
      axisY.forEach((mark, i) => {
        const y = yPixel(1 - i / 2);
        ctx.moveTo(extent.left, y);
        ctx.lineTo(xPixel(1), y);
        ctx.textAlign = 'right';
        ctx.fillText(mark, extent.left - 4, y + 4);
      });
      ctx.stroke();
      ctx.save();
      ctx.beginPath();
      ctx.rect(extent.left - 1, extent.top - 3, extent.width + 2, extent.height + 5);
      ctx.clip();
      function plot(color, fn) {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        for (let i = 0; i <= 140; i++) {
          const x = i / 140;
          const y = yPixel(fn(x));
          if (i === 0) ctx.moveTo(xPixel(x), y);
          else ctx.lineTo(xPixel(x), y);
        }
        ctx.stroke();
      }
      if (key === 'compressor') {
        const comp = compressorControls(fx);
        const active = fx.compressor !== 'off' && !fx.bypassed?.compressor;
        plot(guide, (x) => dbY(-60 + x * 60));
        if (active) plot(trace, (x) => {
          const dry = -60 + x * 60, wet = compressorCurve(dry, comp), mix = fx.compMix / 100;
          return dbY(20 * Math.log10(10 ** (dry / 20) * (1 - mix) + 10 ** (wet / 20) * mix));
        });
        for (const point of [comp.threshold, ratioPoint(comp)]) {
          const value = active ? compressorCurve(point, comp) : point;
          ctx.beginPath();
          ctx.fillStyle = palette('accent');
          ctx.arc(xPixel(dbX(point)), yPixel(dbY(value)), 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (key === 'saturation') {
        plot(guide, (x) => x);
        plot(trace, (x) => fx.saturation && !fx.bypassed?.saturation ? (saturationCurve(x * 2 - 1, fx) * 10 ** (fx.satOutput / 20) + 1) / 2 : x);
      } else if (key === 'delay') {
        ctx.strokeStyle = trace;
        ctx.beginPath();
        const ms = delayMilliseconds(fx, tempo());
        for (let i = 1; i <= Math.min(24, 1800 / ms) && !fx.bypassed?.delay; i++) {
          const x = xPixel(i * ms / 1800);
          ctx.moveTo(x, yPixel(0));
          ctx.lineTo(x, yPixel(fx.delayMix / 100 * (fx.delayFeedback / 100) ** (i - 1)));
        }
        ctx.stroke();
      } else {
        const room = ROOMS[fx.reverb] ?? ROOMS.room;
        const tail = graph.tail() ?? reverbLength(fx);
        plot(trace, (x) => {
          const elapsed = x * 3200 - fx.reverbPre;
          return elapsed < 0 || fx.bypassed?.reverb ? 0 : fx.reverbMix / 100 * Math.max(0, 1 - elapsed / tail) ** room.decay;
        });
      }
      ctx.restore();
    }
  }
  return () => { if (frame === undefined) frame = requestAnimationFrame(draw); };
}
