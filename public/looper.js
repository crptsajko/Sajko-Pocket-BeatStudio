import { rhythmFor } from './rhythm.js';
import { secondsForTicks } from './creative.js?v=creative.4';

export function connectLooper({ $, ready, input, project, sendToPad }) {
  const tracks = Array.from({ length: 3 }, () => ({ layers: [], undo: [], reverse: false, half: false }));
  const status = $('looper-status');
  const output = $('looper-tracks');
  let live = [];
  let pending;
  let clock = 0;
  let context;
  let worklet;
  let run = 0;

  function stopVoices() {
    for (const voice of live) { voice.stop(); voice.disconnect(); }
    live = [];
    clock = 0;
  }

  function cancel() {
    run++;
    if (pending?.node) {
      input().disconnect(pending.node);
      pending.node.disconnect();
      pending.node.port.close();
    }
    pending = undefined;
  }

  function mix(track) {
    if (!track.layers.length) return;
    const size = track.layers[0][0].length;
    return Array.from({ length: 2 }, (_, channel) => {
      const samples = new Float32Array(size);
      for (const layer of track.layers) {
        const data = layer[channel] ?? layer[0];
        for (let i = 0; i < size; i++) samples[i] += data[i] / Math.sqrt(track.layers.length);
      }
      for (let i = 0; i < size; i++) samples[i] = Math.max(-1, Math.min(1, samples[i]));
      return track.reverse ? samples.reverse() : samples;
    });
  }

  function replay(startAt = context.currentTime + .035) {
    stopVoices();
    clock = startAt;
    for (const track of tracks) {
      const channels = mix(track);
      if (!channels) continue;
      const buffer = context.createBuffer(2, channels[0].length, track.rate);
      channels.forEach((channel, index) => buffer.copyToChannel(channel, index));
      const voice = context.createBufferSource();
      voice.buffer = buffer;
      voice.loop = true;
      voice.playbackRate.value = track.half ? .5 : 1;
      voice.connect(context.destination);
      voice.start(startAt);
      live.push(voice);
    }
  }

  async function record(track, overdub) {
    if (pending) return;
    if (overdub && (!track.layers.length || track.layers.length >= 6 || track.half || track.reverse)) return;
    const id = ++run;
    pending = {};
    status.textContent = 'Preparing capture…';
    render();
    try {
      const next = await ready();
      if (id !== run) return;
      if (!next.audioWorklet) throw new Error('Live Looper needs AudioWorklet support.');
      if (context !== next) { context = next; worklet = undefined; }
      worklet ??= context.audioWorklet.addModule(globalThis.SajoPortable?.workletUrl ?? './take-worklet.js?v=creative.4');
      try { await worklet; } catch (error) { worklet = undefined; throw error; }
      if (id !== run) return;
      const rhythm = rhythmFor(project);
      const seconds = overdub ? track.layers[0][0].length / track.rate :
        secondsForTicks(rhythm.ticks * Number($('looper-length').value), project.bpm);
      const earliest = context.currentTime + .18;
      const at = overdub && clock ? clock + Math.max(0, Math.ceil((earliest - clock) / seconds)) * seconds : earliest;
      if (overdub && !clock) replay(at);
      const node = new AudioWorkletNode(context, 'sajo-take', { processorOptions: {
        durationMs: seconds * 1000, startFrame: Math.round(at * context.sampleRate),
      } });
      pending.node = node;
      input().connect(node);
      node.connect(context.destination); // The capture node outputs silence.
      status.textContent = 'Recording ' + (overdub ? 'overdub' : 'loop') + ' · ' + seconds.toFixed(1) + ' s';
      node.onprocessorerror = () => {
        if (id !== run) return;
        cancel(); status.textContent = 'Capture failed.'; render();
      };
      node.port.onmessage = ({ data }) => {
        if (id !== run || data.state !== 'ready') return;
        cancel();
        if (overdub && track.layers.length >= 6) {
          status.textContent = 'Six layers per track. Send the mix to a pad to keep it.';
          render(); return;
        }
        track.undo = track.layers;
        track.layers = overdub ? [...track.layers, data.tracks] : [data.tracks];
        track.rate = data.rate;
        replay();
        status.textContent = 'Loop playing. Overdub to add a layer, or send to a pad.';
        render();
      };
    } catch (error) {
      if (id !== run) return;
      cancel();
      status.textContent = error.message || 'Capture unavailable.';
      render();
    }
  }

  function render() {
    output.replaceChildren(...tracks.map((track, index) => {
      const row = document.createElement('div');
      row.className = 'looper-track';
      const label = document.createElement('strong');
      label.textContent = 'Track ' + (index + 1) + ' · ' + track.layers.length;
      row.append(label);
      function action(label, fn, disabled = false, pressed) {
        const button = document.createElement('button');
        button.className = 'secondary';
        button.type = 'button';
        button.textContent = label;
        button.disabled = disabled;
        if (pressed !== undefined) button.setAttribute('aria-pressed', pressed);
        button.addEventListener('click', fn);
        row.append(button);
      }
      const empty = !track.layers.length;
      action('Record', () => void record(track, false), Boolean(pending));
      action('Overdub', () => void record(track, true), empty || track.half || track.reverse || Boolean(pending));
      action('Undo', () => {
        track.layers = track.undo;
        track.undo = [];
        if (live.length) replay();
        render();
      }, empty || Boolean(pending));
      action('Reverse', () => { track.reverse = !track.reverse; if (live.length) replay(); render(); }, empty || Boolean(pending), track.reverse);
      action('½ speed', () => { track.half = !track.half; if (live.length) replay(); render(); }, empty || Boolean(pending), track.half);
      action('To pad', () => {
        const channels = mix(track);
        if (track.half && track.rate / 2 < 8000) return;
        if (sendToPad({ name: 'Live Loop ' + (index + 1), channels, rate: track.half ? track.rate / 2 : track.rate })) {
          status.textContent = 'Loop saved on a pad.';
        }
      }, empty || Boolean(pending));
      return row;
    }));
    $('looper-play').disabled = Boolean(pending) || tracks.every((track) => !track.layers.length);
  }

  function stop() {
    cancel();
    stopVoices();
    status.textContent = 'Stopped.';
    render();
  }
  $('looper-play').addEventListener('click', () => { replay(); status.textContent = 'Playing.'; });
  $('looper-stop').addEventListener('click', stop);
  render();
  return { stop };
}
