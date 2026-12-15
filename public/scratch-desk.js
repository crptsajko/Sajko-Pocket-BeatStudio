import { decodeSample, MAX_BYTES } from './sample-import.js';

export function deckSpeed(trackBpm, projectBpm, synced) {
  return synced && trackBpm > 0 ? projectBpm / trackBpm : 1;
}

export function crossfadeGains(position) {
  const angle = (Math.max(-1, Math.min(1, position)) + 1) * Math.PI / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

function where(deck, now) {
  if (!deck.voice) return deck.offset;
  const time = deck.offset + Math.max(0, now - deck.started) * deck.speed;
  return deck.voice.loop ? time % deck.buffer.duration : Math.min(time, deck.buffer.duration);
}

export function connectScratchDesk({ $, transport, selectedSample, bpm, onError }) {
  const cross = $('dj-crossfade');
  const decks = [...document.querySelectorAll('[data-deck]')].map((card) => {
    const controls = Object.fromEntries([...card.querySelectorAll('[data-control]')].map((el) => [el.dataset.control, el]));
    return { controls, offset: 0, cue: 0, request: 0, loading: 0 };
  });
  let output;
  let frame;
  let visible = false;
  const updateCross = () => {
    const gains = crossfadeGains(Number(cross.value) / 100);
    cross.setAttribute('aria-valuetext', Number(cross.value) === 0 ? 'Center' :
      (Number(cross.value) < 0 ? 'Deck A ' : 'Deck B ') + Math.abs(Number(cross.value)) + '%');
    if (!output) return;
    decks.forEach((deck, index) => deck.gain.gain.setTargetAtTime(gains[index] * .65, output.context.currentTime, .012));
  };
  cross.addEventListener('input', updateCross);
  updateCross();

  function wire() {
    const next = transport.monitorOutput();
    if (output?.node === next.node) return;
    output = next;
    const { context, node } = output;
    for (const deck of decks) {
      deck.buffer = undefined;
      deck.filter = context.createBiquadFilter();
      deck.filter.type = 'lowpass';
      deck.delay = context.createDelay(2);
      deck.feedback = context.createGain();
      deck.wet = context.createGain();
      deck.gain = context.createGain();
      deck.filter.connect(deck.gain).connect(node);
      deck.filter.connect(deck.delay).connect(deck.feedback).connect(deck.delay);
      deck.delay.connect(deck.wet).connect(deck.gain);
      updateEffects(deck);
    }
    updateCross();
  }
  function updateEffects(deck) {
    if (!deck.filter || !output) return;
    const now = output.context.currentTime;
    const cutoff = Number(deck.controls.filter.value);
    const echo = Number(deck.controls.echo.value) / 100;
    deck.filter.frequency.setTargetAtTime(cutoff, now, .02);
    deck.delay.delayTime.setTargetAtTime(60 / bpm() / 2, now, .05);
    deck.feedback.gain.setTargetAtTime(echo ? .3 : 0, now, .02);
    deck.wet.gain.setTargetAtTime(echo * .7, now, .02);
  }
  function rate(deck) {
    const track = deck.controls.tempo.valueAsNumber;
    if (deck.controls.sync.checked && (!Number.isFinite(track) || track < 40 || track > 240)) {
      throw new Error('Enter a source BPM between 40 and 240 to sync this deck.');
    }
    return deckSpeed(track, bpm(), deck.controls.sync.checked);
  }
  function updateRate(deck) {
    if (!deck.voice) return;
    try {
      const speed = rate(deck);
      const now = output.context.currentTime;
      deck.offset = where(deck, now);
      deck.started = Math.max(deck.started, now);
      deck.speed = speed;
      deck.voice.playbackRate.setValueAtTime(speed, now);
    } catch (error) {
      deck.controls.sync.checked = false;
      updateRate(deck);
      onError(error);
    }
  }
  function stop(deck, rewind = false) {
    deck.request++;
    if (deck.voice) {
      deck.offset = where(deck, output.context.currentTime);
      deck.voice.stop();
      deck.voice = undefined;
    }
    if (rewind) deck.offset = deck.cue;
    paint(deck);
  }
  function start(deck, at, speed) {
    const { context } = output;
    if (!deck.buffer) {
      deck.buffer = context.createBuffer(deck.sample.channels.length, deck.sample.channels[0].length, deck.sample.rate);
      deck.sample.channels.forEach((samples, index) => deck.buffer.copyToChannel(samples, index));
    }
    if (deck.offset >= deck.buffer.duration) deck.offset = deck.cue;
    const voice = context.createBufferSource();
    voice.buffer = deck.buffer;
    voice.loop = deck.controls.loop.checked;
    voice.playbackRate.value = speed;
    voice.connect(deck.filter);
    voice.onended = () => {
      voice.disconnect();
      if (deck.voice !== voice) return;
      deck.voice = undefined;
      deck.offset = deck.cue;
      paint(deck);
    };
    deck.voice = voice;
    deck.speed = speed;
    deck.started = at;
    voice.start(at, deck.offset);
    paint(deck);
  }
  function paint(deck) {
    const { controls, sample } = deck;
    const offset = where(deck, output?.context.currentTime ?? 0);
    controls.play.textContent = deck.voice ? 'Pause' : 'Play';
    controls.play.setAttribute('aria-pressed', Boolean(deck.voice));
    controls.position.value = Number(offset.toFixed(2));
    controls.clock.value = offset.toFixed(2) + ' s';
    controls.cueLabel.value = 'Cue: ' + deck.cue.toFixed(2) + ' s';
    controls.title.textContent = sample?.name ?? 'No audio loaded';
    for (const key of ['play', 'stop', 'position', 'cue', 'mark']) controls[key].disabled = !sample;
    if (controls.disc) controls.disc.style.transform = 'rotate(' + offset * 200 + 'deg)';
  }
  function load(deck, sample) {
    deck.loading++;
    stop(deck);
    deck.sample = sample;
    deck.buffer = undefined;
    deck.offset = deck.cue = 0;
    deck.controls.position.max = sample.channels[0].length / sample.rate;
    deck.controls.tempo.value = Number.isFinite(sample.bpm) ? Math.round(sample.bpm) : '';
    deck.controls.sync.checked = false;
    paint(deck);
  }
  async function play(deck) {
    if (!deck.sample) return;
    if (deck.voice) { stop(deck); return; }
    const request = ++deck.request;
    try {
      const speed = rate(deck);
      await transport.ready();
      if (request !== deck.request) return;
      wire();
      start(deck, output.context.currentTime + .015, speed);
    } catch (error) { onError(error); }
  }
  function seek(deck, seconds) {
    const playing = Boolean(deck.voice);
    stop(deck);
    deck.offset = seconds;
    if (playing) start(deck, output.context.currentTime + .006, deck.speed);
    else paint(deck);
  }
  for (const deck of decks) {
    const c = deck.controls;
    c.pad.addEventListener('click', () => {
      const sample = selectedSample();
      if (sample) load(deck, sample);
      else onError(new Error('Select a pad with audio first.'));
    });
    c.file.addEventListener('change', async () => {
      const file = c.file.files[0];
      c.file.value = '';
      if (!file) return;
      const request = ++deck.loading;
      try {
        if (file.size > MAX_BYTES) throw new Error('Choose an audio file under 25 MB.');
        const sample = await decodeSample(await file.arrayBuffer(), file.name);
        if (request === deck.loading) load(deck, sample);
      } catch (error) { if (request === deck.loading) onError(error); }
    });
    c.play.addEventListener('click', () => void play(deck));
    c.stop.addEventListener('click', () => stop(deck, true));
    c.position.addEventListener('input', () => seek(deck, Number(c.position.value)));
    c.cue.addEventListener('click', () => seek(deck, deck.cue));
    // Scrub the loaded track by dragging the platter. The range is its keyboard equivalent.
    let jog;
    c.disc.addEventListener('pointerdown', (event) => {
      if (!deck.sample || event.button !== 0 || jog) return;
      jog = { id: event.pointerId, x: event.clientX, seconds: where(deck, output?.context.currentTime ?? 0), last: -Infinity };
      c.disc.setPointerCapture(event.pointerId);
    });
    function jogTo(event) {
      if (jog?.id !== event.pointerId) return;
      const length = Number(c.position.max);
      seek(deck, Math.max(0, Math.min(length - .002, jog.seconds + (event.clientX - jog.x) * length / 450)));
      jog.last = event.timeStamp;
    }
    c.disc.addEventListener('pointermove', (event) => {
      if (jog?.id === event.pointerId && event.timeStamp - jog.last >= 35) jogTo(event);
    });
    c.disc.addEventListener('pointerup', (event) => { if (jog?.id === event.pointerId && event.clientX !== jog.x) jogTo(event); });
    c.disc.addEventListener('lostpointercapture', () => { jog = undefined; });
    c.mark.addEventListener('click', () => {
      deck.cue = where(deck, output?.context.currentTime ?? 0);
      paint(deck);
    });
    c.loop.addEventListener('change', () => {
      if (!deck.voice) return;
      const offset = where(deck, output.context.currentTime);
      deck.voice.loop = c.loop.checked;
      // Re-anchor the UI position from the same offset when exiting a loop.
      seek(deck, offset);
    });
    for (const item of [c.tempo, c.sync]) item.addEventListener('change', () => updateRate(deck));
    for (const item of [c.filter, c.echo]) item.addEventListener('input', () => updateEffects(deck));
    paint(deck);
  }
  $('dj-play-both').addEventListener('click', async () => {
    if (!decks.every((deck) => deck.sample)) { onError(new Error('Load audio onto both decks first.')); return; }
    try {
      const rates = decks.map(rate);
      decks.forEach((deck) => stop(deck, true));
      const requests = decks.map((deck) => deck.request);
      await transport.ready();
      if (decks.some((deck, index) => deck.request !== requests[index])) return;
      wire();
      const at = output.context.currentTime + .025;
      decks.forEach((deck, index) => start(deck, at, rates[index]));
    } catch (error) { onError(error); }
  });

  function animate() {
    frame = undefined;
    if (!visible) return;
    for (const deck of decks) if (deck.voice) paint(deck);
    frame = requestAnimationFrame(animate);
  }
  return {
    show(enabled) {
      visible = enabled;
      if (visible && frame === undefined) animate();
      else if (!visible && frame !== undefined) { cancelAnimationFrame(frame); frame = undefined; }
    },
    stop() { decks.forEach((deck) => stop(deck, true)); },
    tempoChanged() { decks.forEach((deck) => { updateRate(deck); updateEffects(deck); }); },
  };
}
