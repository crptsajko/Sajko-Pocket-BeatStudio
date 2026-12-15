import { createMixGraph } from './mix.js';
import { eachEvent, songBars } from './song.js';
import { click, nearestStep, createPadPlayer } from './audio.js?v=0.11.0';
import { rhythmFor, tickTime } from './rhythm.js';
import { createLivePads } from './live-pads.js';

export function createTransport(project, getSample, onStep, onToggle) {
  let context;
  let graph;
  let player;
  let showMeter = false;
  let timer;
  let frame;
  let nextTime;
  let eventIndex = 0;
  let position = -1;
  let lastTick = -1;
  let nextBar = 0;
  let currentBar = 0;
  let song = false;
  let display = [];
  let lastPoint;
  let rhythm;
  let lead = 0;
  let leadTotal = 0;
  let playableAt = 0;
  const clicks = new Set();
  let sliceVoice;
  let sliceRequest = 0;

  async function ready() {
    if (!context || context.state === 'closed') {
      const OutputContext = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!OutputContext) throw new Error('This browser cannot play Web Audio.');
      context = new OutputContext();
      graph = undefined;
    }
    if (context.state !== 'running') {
      const was = context;
      let timer;
      try {
        await Promise.race([was.resume(), new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Audio output is paused. Click Test sound or try again in a separate browser window.')), 2000);
        })]);
      } finally { clearTimeout(timer); }
    }
    if (!graph) {
      graph = createMixGraph(context, context.destination, project);
      graph.meter(showMeter);
      player = createPadPlayer(context, graph);
    }
    return context;
  }

  const live = createLivePads(async (pad, sustain, current) => {
    await ready();
    if (!current()) return;
    return player.play(pad, getSample(pad), project.settings[pad], null, project.bpm, context.currentTime + .006, sustain);
  }, onToggle);

  function scheduleClick(at, beat) {
    const level = project.clickVolume ?? 80;
    if (level <= 0) return;
    const source = click(context, graph.monitor, at, beat === 0, level);
    clicks.add(source);
    source.onended = () => clicks.delete(source);
  }

  function schedule() {
    const now = context.currentTime;
    if (nextTime < now) nextTime = now + .012;
    while (nextTime < now + .09) {
      const at = nextTime;
      if (lead > 0) {
        const index = (leadTotal - lead) % rhythm.pulses.length;
        display.push({ cell: -1, bar: -1, time: at, count: index + 1 });
        scheduleClick(at, index);
        nextTime += tickTime(rhythm.pulses[index], project.bpm);
        if (--lead === 0) playableAt = nextTime;
        continue;
      }

      const { tick, cell, beat } = rhythm.events[eventIndex];
      display.push({ cell, tick, bar: nextBar, time: at });
      eachEvent(project, song ? nextBar : -1, 0, (pad, note) => {
        player.play(pad, getSample(pad), project.settings[pad], note, project.bpm, at);
      }, tick);
      if (project.metronome && beat >= 0) scheduleClick(at, beat);
      nextTime += tickTime(rhythm.events[eventIndex + 1]?.tick ?? rhythm.ticks, project.bpm, project.swing) -
        tickTime(tick, project.bpm, project.swing);
      eventIndex = (eventIndex + 1) % rhythm.events.length;
      if (song && eventIndex === 0) nextBar = (nextBar + 1) % songBars(project);
    }
  }

  function animate() {
    const now = context.currentTime;
    while (display.length && display[0].time <= now) {
      const point = display.shift();
      if (point.count) onStep(-1, -1, point.count);
      else {
        lastTick = point.tick;
        currentBar = point.bar;
        if (point.cell < 0) continue;
        lastPoint = point;
        position = point.cell;
        onStep(position, song ? currentBar : -1, 0);
      }
    }
    frame = requestAnimationFrame(animate);
  }

  function stopSlice() {
    sliceRequest++;
    sliceVoice?.release();
    sliceVoice = undefined;
  }

  return {
    ready, live,
    audition: async (pad, settings = project.settings[pad], note = null) => {
      await ready();
      const sample = getSample(pad);
      if (sample) player.play(pad, sample, settings, note, project.bpm, context.currentTime + .006);
    },
    stopSlice,
    auditionSlice: async (pad, region, loop, ended) => {
      stopSlice();
      const request = sliceRequest;
      const sample = getSample(pad);
      await ready();
      if (request !== sliceRequest) return;
      const voice = player.play(pad, sample, { ...project.settings[pad], ...region }, null,
        project.bpm, context.currentTime + .006, loop);
      sliceVoice = voice;
      if (voice) voice.onEnd(() => {
        if (sliceVoice !== voice) return;
        sliceVoice = undefined;
        ended();
      });
      else ended();
    },
    testOutput: async () => {
      await ready();
      // Bypass project mutes and faders to isolate the browser/device output.
      click(context, context.destination, context.currentTime + .015, true, 45);
      click(context, context.destination, context.currentTime + .19, false, 45);
    },
    start: (mode = false) => {
      song = mode;
      rhythm = rhythmFor(project);
      nextTime = context.currentTime + .035;
      lead = position < 0 ? (project.countIn ?? 0) * rhythm.pulses.length : 0;
      leadTotal = lead;
      playableAt = lead ? Infinity : nextTime;
      schedule();
      timer = setInterval(schedule, 20);
      animate();
    },
    halt: (reset) => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
      stopSlice();
      player?.stop();
      live.stop();
      for (const source of clicks) source.stop();
      clicks.clear();
      const layout = rhythm ?? rhythmFor(project);
      if (reset || position < 0) {
        position = -1;
        lastTick = -1;
        eventIndex = 0;
        nextBar = 0;
      } else {
        eventIndex = layout.events.findIndex((event) => event.tick > lastTick);
        if (eventIndex < 0) {
          eventIndex = 0;
          nextBar = (currentBar + 1) % (song ? songBars(project) : 1);
        } else nextBar = currentBar;
      }
      display = [];
      lastPoint = undefined;
      lead = 0;
      onStep(position, reset || !song ? -1 : currentBar, 0);
    },
    recordStep: () => {
      if (!context || context.currentTime < playableAt) return null;
      const event = rhythm.events[eventIndex];
      const future = rhythm.events.slice(eventIndex).find(({ cell }) => cell >= 0);
      const nextCell = future?.cell ?? 0;
      const futureTick = future?.tick ?? rhythm.ticks;
      const distance = tickTime(futureTick, project.bpm, project.swing) - tickTime(event.tick, project.bpm, project.swing);
      return nearestStep([
        ...(lastPoint ? [{ step: lastPoint.cell, time: lastPoint.time }] : []),
        ...display.filter((point) => point.cell >= 0).map((point) => ({ step: point.cell, time: point.time })),
        { step: nextCell, time: nextTime + distance },
      ], context.currentTime);
    },
    setMaster: () => graph?.update('master'),
    updateMix: (scope) => graph?.update(scope),
    meter(enabled) {
      showMeter = enabled;
      graph?.meter(enabled);
    },
    peak: () => graph?.peak() ?? 0,
  };
}
