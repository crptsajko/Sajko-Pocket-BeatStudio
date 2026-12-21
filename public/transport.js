import { hitOffsets, MAX_NUDGE_MS, recordedPosition, stepHitSettings } from './step-groove.js';
import { prepareEffects, rateCrusherReady } from './fx-worklet.js';
import { createMixGraph } from './mix.js?v=fx.1';
import { eachEvent, songBars, patternLength } from './song.js?v=groove.1';
import { click, createPadPlayer, playSampleVoice } from './audio.js?v=groove.1';
import { rhythmFor, tickTime } from './rhythm.js';
import { createLivePads } from './live-pads.js?v=pad.2';
import { createNoteRepeat, REPEAT_RATES } from './note-repeat.js?v=pad.2';

export function createTransport(project, getSample, onStep, onToggle, { onRepeat, isRecording, onVoice, latency = "interactive", countIn = () => true }) {
  let context;
  let graph;
  let player;
  let showMeter = false;
  let meterPads;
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
  const pending = [];
  let lastPoint;
  let rhythm;
  let lead = 0;
  let leadTotal = 0;
  let playableAt = 0;
  let repeatTimer;
  let repeatRate = REPEAT_RATES['1/16'];
  let freeTime;
  let freeIndex;
  const clicks = new Set();
  let sliceVoice;
  let sliceRequest = 0;
  const repeat = createNoteRepeat(onRepeat);
  const repeatVoices = new Set();
  const now = () => context?.currentTime ?? 0;

  async function ready() {
    if (!context || context.state === 'closed') {
      const OutputContext = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!OutputContext) throw new Error('This browser cannot play Web Audio.');
      context = new OutputContext({ latencyHint: latency });
      graph = undefined;
    }
    if (context.state !== 'running') {
      const was = context;
      let timer;
      try {
        await Promise.race([was.resume(), new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Audio output is paused. Try again in a separate browser window.')), 2000);
        })]);
      } finally { clearTimeout(timer); }
    }
    if (!graph) await prepareEffects(context);
    if (!graph) {
      graph = createMixGraph(context, context.destination, project);
      graph.meter(showMeter, meterPads);
      player = createPadPlayer(context, graph);
    }
    return context;
  }

  const live = createLivePads(async (pad, sustain, current, note) => {
    await ready();
    if (!current()) return;
    return playPad(pad, project.settings[pad], note, context.currentTime + .006, sustain);
  }, onToggle);

  function playRepeat(pad, at) {
    const voice = playPad(pad, project.settings[pad], null, at);
    if (voice) {
      const entry = { pad, voice };
      repeatVoices.add(entry);
      voice.onEnd(() => repeatVoices.delete(entry));
    }
    return voice;
  }

  function playPad(pad, settings, note, at, sustain = false, visualPad = pad, bpm = project.bpm) {
    const sample = getSample(pad);
    const voice = player.play(pad, sample, settings, note, bpm, at, sustain);
    if (voice) onVoice?.(visualPad, sample, voice, context, at);
    return voice;
  }

  function playDraft(sample, settings, sustain, bpm = project.bpm) {
    const at = context.currentTime + .006;
    const voice = playSampleVoice(context, context.destination, sample,
      { ...settings, volume: settings.volume * project.master / 100, bpm, sustain }, at);
    onVoice?.(null, sample, voice, context, at);
    return voice;
  }

  function stopFreeRepeat() {
    clearInterval(repeatTimer);
    repeatTimer = undefined;
  }

  function scheduleFreeRepeat() {
    const current = now();
    repeat.flush(current);
    const layout = rhythmFor(project);
    if (freeTime < current) freeTime = current + .012;
    while (freeTime < current + .09) {
      const tick = layout.events[freeIndex].tick;
      repeat.schedule(freeTime, tick, repeatRate, null, (pad) => playRepeat(pad, freeTime));
      freeTime += tickTime(layout.events[freeIndex + 1]?.tick ?? layout.ticks, project.bpm, project.swing) -
        tickTime(tick, project.bpm, project.swing);
      freeIndex = (freeIndex + 1) % layout.events.length;
    }
  }

  function releaseRepeat() {
    repeat.clear(now());
    stopFreeRepeat();
  }

  function scheduleClick(at, beat) {
    const level = project.clickVolume ?? 80;
    if (level <= 0) return;
    const source = click(context, graph.monitor, at, beat === 0, level);
    clicks.add(source);
    source.onended = () => clicks.delete(source);
  }

  function schedule() {
    const now = context.currentTime;
    repeat.flush(now);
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
      nextBar %= song ? songBars(project) : patternLength(project, project.active);
      display.push({ cell, tick, bar: nextBar, time: at });
      const stepPads = repeat.active() && tick % repeatRate === 0 ? new Set() : null;
      eachEvent(project, song ? nextBar : -1, 0, (pad, note, groove) => {
        if (!note) stepPads?.add(pad);
        for (const offset of hitOffsets(project, tick, groove, note)) pending.push({ pad, note, groove, at: at + offset });
      }, tick, nextBar);
      if (stepPads) {
        const pattern = !song && isRecording() ? project.active : null;
        const bar = nextBar;
        pending.push({ at, repeat: (time) => {
          repeat.schedule(time, tick, repeatRate, pattern, (pad) => {
            if (!stepPads.has(pad)) return playRepeat(pad, time);
          }, bar);
        } });
      }
      if (project.metronome && beat >= 0) scheduleClick(at, beat);
      nextTime += tickTime(rhythm.events[eventIndex + 1]?.tick ?? rhythm.ticks, project.bpm, project.swing) -
        tickTime(tick, project.bpm, project.swing);
      eventIndex = (eventIndex + 1) % rhythm.events.length;
      if (eventIndex === 0) nextBar = (nextBar + 1) % (song ? songBars(project) : patternLength(project, project.active));
    }
    const horizon = nextTime - MAX_NUDGE_MS / 1000;
    pending.sort((a, b) => a.at - b.at);
    let count = 0;
    while (count < pending.length && pending[count].at < horizon) {
      const entry = pending[count++];
      const at = Math.max(now, entry.at);
      if (entry.repeat) entry.repeat(at);
      else playPad(entry.pad, stepHitSettings(project.settings[entry.pad], entry.groove), entry.note, at);
    }
    if (count) pending.splice(0, count);
  }

  function animate() {
    const now = context.currentTime;
    repeat.flush(now);
    while (display.length && display[0].time <= now) {
      const point = display.shift();
      if (point.count) onStep(-1, -1, point.count);
      else {
        lastTick = point.tick;
        currentBar = point.bar;
        if (point.cell < 0) continue;
        lastPoint = point;
        position = point.cell;
        onStep(position, song ? currentBar : -1, 0, currentBar);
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
    setRepeatRate(rate) {
      repeatRate = REPEAT_RATES[rate];
      repeat.cancelPending(now());
    },
    async pressRepeat(pad, token) {
      repeat.press(token, pad);
      try { await ready(); } catch (error) {
        repeat.release(token, now());
        throw error;
      }
      if (timer !== undefined || repeatTimer !== undefined || !repeat.active()) return;
      freeTime = now() + .015;
      freeIndex = 0;
      scheduleFreeRepeat();
      repeatTimer = setInterval(scheduleFreeRepeat, 20);
    },
    release(token) {
      live.release(token);
      repeat.release(token, now());
      if (!repeat.active()) stopFreeRepeat();
    },
    releaseHeld() {
      live.releaseHeld();
      releaseRepeat();
    },
    cutOtherLivePads(pad) {
      live.stopOthers(pad);
      for (const entry of repeatVoices) {
        if (entry.pad === pad) continue;
        entry.voice.release();
        repeatVoices.delete(entry);
      }
      repeat.stopOthers(pad, now());
      if (!repeat.active()) stopFreeRepeat();
    },
    stopPad(pad) {
      live.stopPad(pad);
      repeat.stopPad(pad, now());
      if (!repeat.active()) stopFreeRepeat();
    },
    releaseRepeat,
    audition: async (pad, settings = project.settings[pad], note = null, visualPad = pad, sustain = false, bpm) => {
      await ready();
      return playPad(pad, settings, note, context.currentTime + .006, sustain, visualPad, bpm);
    },
    auditionDraft: async (sample, settings, sustain = false, bpm) => {
      await ready();
      return playDraft(sample, settings, sustain, bpm);
    },
    stopSlice,
    auditionSlice: async (pad, region, loop, ended, draft) => {
      stopSlice();
      const request = sliceRequest;
      await ready();
      if (request !== sliceRequest) return;
      const voice = draft
        ? playDraft(draft.sample, { ...draft.settings, ...region }, loop)
        : playPad(pad, { ...project.settings[pad], ...region }, null, context.currentTime + .006, loop);
      sliceVoice = voice;
      if (voice) voice.onEnd(() => {
        if (sliceVoice !== voice) return;
        sliceVoice = undefined;
        ended();
      });
      else ended();
    },
    start: (mode = false) => {
      stopFreeRepeat();
      repeat.cancelPending(now());
      song = mode;
      nextBar %= song ? songBars(project) : patternLength(project, project.active);
      rhythm = rhythmFor(project);
      nextTime = context.currentTime + .035;
      lead = position < 0 && countIn() ? (project.countIn ?? 0) * rhythm.pulses.length : 0;
      leadTotal = lead;
      playableAt = lead ? Infinity : nextTime;
      schedule();
      timer = setInterval(schedule, 20);
      animate();
    },
    halt: (reset) => {
      clearInterval(timer);
      timer = undefined;
      cancelAnimationFrame(frame);
      releaseRepeat();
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
          nextBar = (currentBar + 1) % (song ? songBars(project) : patternLength(project, project.active));
        } else nextBar = currentBar;
      }
      display = [];
      pending.length = 0;
      lastPoint = undefined;
      lead = 0;
      onStep(position, reset || !song ? -1 : currentBar, 0);
    },
    recordStep: (quantize = true) => {
      if (!context || context.currentTime < playableAt) return null;
      const event = rhythm.events[eventIndex];
      const future = rhythm.events.slice(eventIndex).find(({ cell }) => cell >= 0);
      const nextCell = future?.cell ?? 0;
      const futureTick = future?.tick ?? rhythm.ticks;
      const distance = tickTime(futureTick, project.bpm, project.swing) - tickTime(event.tick, project.bpm, project.swing);
      const candidates = [
        ...(lastPoint ? [{ step: lastPoint.cell, bar: lastPoint.bar, time: lastPoint.time }] : []),
        ...display.filter((point) => point.cell >= 0).map((point) => ({ step: point.cell, bar: point.bar, time: point.time })),
        { step: nextCell, bar: (nextBar + (future ? 0 : 1)) % patternLength(project, project.active), time: nextTime + distance },
      ];
      return recordedPosition(candidates, context.currentTime, project.bpm, quantize);
    },
    setMaster: () => graph?.update('master'),
    updateMix: (scope) => graph?.update(scope),
    meter(enabled, pads) {
      showMeter = enabled;
      meterPads = pads;
      graph?.meter(enabled, pads);
    },
    rateCrusherAvailable: () => !context || rateCrusherReady(context),
    reduction: (scope, key) => graph?.reduction(scope, key) ?? 0,
    spectrum: (scope) => graph?.spectrum(scope),
    peak: () => graph?.peak() ?? 0,
    levels: () => graph?.levels() ?? { master: [0, 0], pads: {} },
  };
}
