import { humanizedHit, songAutomation } from './studio-tools.js';
import { playsHit } from './creative.js?v=studio.1';
import { hitOffsets, MAX_NUDGE_MS, stepHitSettings } from './step-groove.js?v=studio.1';
import { prepareEffects, rateCrusherReady } from './fx-worklet.js';
import { createMixGraph } from './mix.js?v=studio.1';
import { eachEvent, songBars, patternLength, songEndTick, songBlocksForLane, automationAt, LANES } from './song.js?v=studio.1';
import { click, createPadPlayer, playSampleVoice } from './audio.js?v=studio.1';
import { rhythmFor, tickTime } from './rhythm.js';
import { createLivePads } from './live-pads.js?v=pad.2';
import { createNoteRepeat, REPEAT_RATES } from './note-repeat.js?v=pad.2';

export function createTransport(project, getSample, onStep, onToggle, { onRepeat, onVoice, onEnd, nextScene, onSceneBar, loop = () => true, loopRange = () => undefined, latency = "interactive", countIn = () => true }) {
  let context;
  let graph;
  let player;
  let showMeter = false;
  let meterPads;
  let timer;
  let frame;
  let nextTime;
  let endTime;
  let eventIndex = 0;
  let position = -1;
  let lastTick = -1;
  let nextBar = 0;
  let currentBar = 0;
  let pass = 0;
  let clips;
  let songEnd;
  let window;
  let song = false;
  let display = [];
  const pending = [];
  let rhythm;
  let lead = 0;
  let leadTotal = 0;
  let repeatTimer;
  let repeatRate = REPEAT_RATES['1/16'];
  let freeTime;
  let freeIndex;
  const clicks = new Set();
  let sliceVoice;
  let sliceRequest = 0;
  const repeat = createNoteRepeat((hit) => onRepeat?.(hit, performance.now() - (now() - hit.at) * 1000));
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
      player = createPadPlayer(context, graph, getSample);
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

  let performing = false, liveScene;
  function schedule() {
    const now = context.currentTime;
    repeat.flush(now);
    const end = performing ? Infinity : window?.end ?? (song ? songEnd ??= songEndTick(project) : patternLength(project, project.active) * rhythm.ticks);
    if (nextTime < now) nextTime = now + .012;
    while (endTime === undefined && nextTime < now + .09) {
      const at = nextTime;
      if (lead > 0) {
        const index = (leadTotal - lead) % rhythm.pulses.length;
        display.push({ cell: -1, bar: -1, time: at, count: index + 1 });
        scheduleClick(at, index);
        nextTime += tickTime(rhythm.pulses[index], project.bpm);
        lead--;
        continue;
      }

      if (nextBar * rhythm.ticks + rhythm.events[eventIndex].tick >= end) {
        if (!loop()) { endTime = nextTime; break; }
        pass++;
        seek(window?.start ?? 0);
      }
      const { tick, cell, beat } = rhythm.events[eventIndex];
      if (performing && tick === 0) liveScene = nextScene(nextBar);
      display.push({ cell, tick, bar: nextBar, time: at, scene: performing ? liveScene : undefined });
      if (song && project.songCuts && !clips) clips = LANES.map((_, lane) => songBlocksForLane(project, lane));
      const point = performing ? undefined : automationAt(project, song, nextBar, tick, clips);
      if (song) graph.songAutomation(songAutomation(project, nextBar * rhythm.ticks + tick), Math.max(now, at));
      if (point || tick === 0 && nextBar === 0 && project.xyAutomation) graph.performanceFx(point, Math.max(now, at));
      const stepPads = repeat.active() && tick % repeatRate === 0 ? new Set() : null;
      eachEvent(project, song ? nextBar : -1, 0, (pad, note, groove, cycle) => {
        if (!playsHit(note ?? groove, nextBar, tick, pad, pass, note?.key, cycle === undefined ? pass : pass + cycle)) return;
        if (!note) stepPads?.add(pad);
        const hit = humanizedHit(project, pad, note, groove, nextBar, tick, pass);
        for (const offset of hitOffsets(project, tick, hit.groove, hit.note, hit.shift)) pending.push({ ...hit, pad, at: at + offset });
      }, tick, nextBar, clips, undefined, performing ? liveScene : undefined);
      if (stepPads) {
        const bar = nextBar;
        pending.push({ at, repeat: (time) => {
          repeat.schedule(time, tick, repeatRate, null, (pad) => {
            if (!stepPads.has(pad)) return playRepeat(pad, time);
          }, bar);
        } });
      }
      if (project.metronome && beat >= 0) scheduleClick(at, beat);
      nextTime += tickTime(Math.min(end - nextBar * rhythm.ticks, rhythm.events[eventIndex + 1]?.tick ?? rhythm.ticks), project.bpm, project.swing) -
        tickTime(tick, project.bpm, project.swing);
      eventIndex = (eventIndex + 1) % rhythm.events.length;
      if (eventIndex === 0) nextBar++;
    }
    const horizon = endTime ?? (nextTime - Math.max(MAX_NUDGE_MS, project.tools?.human ? MAX_NUDGE_MS + 18 : 0) / 1000);
    pending.sort((a, b) => a.at - b.at);
    let count = 0;
    while (count < pending.length && pending[count].at < horizon) {
      const entry = pending[count++];
      const at = Math.max(now, entry.at);
      if (entry.repeat) entry.repeat(at);
      else playPad(entry.pad, stepHitSettings(project.settings[entry.pad], entry.groove, project.bpm), entry.note, at);
    }
    if (count) pending.splice(0, count);
  }

  function seek(absoluteTick) {
    nextBar = Math.floor(absoluteTick / rhythm.ticks);
    eventIndex = rhythm.events.findIndex(({ tick }) => tick >= absoluteTick % rhythm.ticks);
    if (eventIndex < 0) { nextBar++; eventIndex = 0; }
  }

  function animate() {
    const now = context.currentTime;
    repeat.flush(now);
    while (display.length && display[0].time <= now) {
      const point = display.shift();
      if (point.count) onStep(-1, -1, point.count);
      else {
        if (point.scene && point.tick === 0) onSceneBar?.(point.scene);
        lastTick = point.tick;
        currentBar = point.bar;
        if (point.cell < 0) continue;
        position = point.cell;
        onStep(position, song ? currentBar : -1, 0, performing ? 0 : currentBar);
      }
    }
    if (endTime !== undefined && now >= endTime) {
      halt(true);
      onEnd?.();
      return;
    }
    frame = requestAnimationFrame(animate);
  }

  function stopSlice() {
    sliceRequest++;
    sliceVoice?.release();
    sliceVoice = undefined;
  }

  function halt(reset) {
    clearInterval(timer);
    timer = undefined;
    cancelAnimationFrame(frame);
    releaseRepeat();
    stopSlice();
    player?.stop();
    graph?.resetPerformance();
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
    lead = 0;
    endTime = undefined;
    onStep(position, reset || !song ? -1 : currentBar, 0);
  }

  return {
    ready, live, halt,
    mixOutput: () => graph.output,
    performanceFx: (point) => graph?.performanceFx(point),
    arrangementChanged() { clips = undefined; songEnd = undefined; },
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
    start: (mode = false, sceneMode = false) => {
      performing = sceneMode;
      liveScene = undefined;
      stopFreeRepeat();
      repeat.cancelPending(now());
      song = mode;
      nextBar %= song ? songBars(project) : patternLength(project, project.active);
      rhythm = rhythmFor(project);
      clips = undefined;
      songEnd = undefined;
      window = !performing && loop() ? loopRange(song) : undefined;
      if (position < 0 || window && (nextBar * rhythm.ticks < window.start || nextBar * rhythm.ticks >= window.end)) {
        seek(window?.start ?? 0);
        pass = 0;
      }
      nextTime = context.currentTime + .035;
      lead = position < 0 && countIn() ? (project.countIn ?? 0) * rhythm.pulses.length : 0;
      leadTotal = lead;
      schedule();
      timer = setInterval(schedule, 20);
      animate();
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
