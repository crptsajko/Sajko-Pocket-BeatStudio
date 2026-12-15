import { BANKS, BANK_SIZE, bankOf, padLabel, padSlots } from './banks.js';
import { duration } from './audio.js?v=0.11.0';
import { analyzeSample, automaticCuts, barCuts, equalCuts, extractSlice, gridCuts, MAX_GRID_CUTS, MIN_SLICE_SECONDS, sliceRegions } from './sample-analysis.js';
import { icon } from './icons.js';

export function connectChopper({ pad, padName, padHasSound, trim, audition, stopAudition, transfer, applyTempo, inset, toView, waveformFraction, tempo, beatsPerBar, onAssignMode, playTrim, onAudioError }) {
  const $ = (id) => document.getElementById(id);
  const cache = new WeakMap();
  let sample;
  let sourcePad;
  let cuts = [];
  let open = false;
  let target;
  let mode = 'cut';
  let picked = null;
  let preview;
  const actionButtons = [...document.querySelectorAll('[data-chop-mode]')];
  const hint = $('chop-hint');
  const descriptions = {
    cut: 'Tap the waveform to add a marker. Drag a marker to move it or tap to remove it.',
    listen: 'Tap the waveform between markers or a numbered marker to hear its slice.',
    assign: 'Tap a numbered marker, then choose Send to… or tap a destination pad. You can also drag a marker onto a pad.',
    trim: 'Drag the IN / OUT handles to trim, or drag a zoomed waveform to pan.',
  };
  const markerHint = () => mode === 'cut' && style.value === 'tap' ?
    'During preview, tap the waveform or Drop marker to mark the current position.' : descriptions[mode];
  const style = $('chop-style');
  const tapPlay = $('chop-tap-play');
  const tapMark = $('chop-tap-mark');
  let tapVoice;
  let tapRequest = 0;
  function stopTap() {
    tapRequest++;
    tapVoice?.release();
    tapVoice = undefined;
    tapPlay.textContent = 'Play trim';
    tapPlay.disabled = false;
    tapMark.disabled = true;
  }
  function refreshStyle() {
    stopTap();
    const name = style.value;
    $('chop-division').hidden = name !== 'beat';
    $('chop-bars').hidden = name !== 'bars';
    $('chop-count').hidden = name !== 'equal';
    $('chop-auto').hidden = name === 'manual' || name === 'tap';
    tapPlay.hidden = tapMark.hidden = name !== 'tap';
    $('chop-style-hint').textContent = {
      attacks: 'Find strong attacks in the trimmed audio.',
      beat: 'Start at trim IN and follow the project BPM.',
      bars: 'Make loop-length slices using the project BPM and time signature.',
      equal: 'Split the trim into the selected number of equal pieces.',
      tap: 'Play the trim, then drop markers in time with the audio. Existing markers stay.',
      manual: 'Place or adjust markers yourself with the Mark tool.',
    }[name];
  }
  function dropTapMarker() {
    const fraction = tapVoice?.progress();
    if (fraction != null) addCut(fraction * duration(sample));
  }
  style.addEventListener('change', () => {
    refreshStyle();
    if (style.value === 'tap' || style.value === 'manual') setMode('cut');
    else if (mode === 'cut') $('chop-hint').textContent = descriptions.cut;
  });
  tapMark.addEventListener('click', dropTapMarker);
  tapPlay.addEventListener('click', async () => {
    if (tapVoice) { stopTap(); return; }
    stopPreview();
    const request = ++tapRequest;
    tapPlay.disabled = true;
    try {
      const voice = await playTrim();
      if (request !== tapRequest) { voice?.release(); return; }
      if (!voice) {
        $('chop-status').textContent = 'No sound from this pad. Check its level, mute and solo.';
        return;
      }
      tapVoice = voice;
      tapPlay.textContent = 'Stop preview';
      tapMark.disabled = false;
      voice.onEnd(() => { if (tapVoice === voice) stopTap(); });
    } catch (error) {
      if (request === tapRequest) onAudioError(error);
    } finally {
      if (request === tapRequest) tapPlay.disabled = false;
    }
  });
  refreshStyle();

  const available = () => !$('sample-editor-page').hidden;

  function syncWaveMode() {
    $('chop-markers').hidden = !open || mode === 'trim';
    $('waveform').classList.toggle('is-chopping', open && mode !== 'trim');
    $('waveform').dataset.chopMode = mode;
  }

  function setMode(value) {
    if (value !== 'cut') stopTap();
    mode = value;
    picked = null;
    if (mode === 'assign') onAssignMode();
    actionButtons.forEach((node) => node.setAttribute('aria-pressed', node.dataset.chopMode === mode));
    syncWaveMode();
    hint.textContent = markerHint() + (mode === 'assign' && !available() ? ' Open Sample Editor to see destinations.' : '');
    render();
  }
  actionButtons.forEach((node) => node.addEventListener('click', () => setMode(node.dataset.chopMode)));

  function confirm(parts, destinations, indices) {
    target = { sample, parts, destinations, indices, single: Boolean(indices), settings: { ...trim(), start: 0, end: 1 } };
    $('chop-targets').textContent = 'This replaces sounds on pads ' + destinations.map(padLabel).join(', ') +
      '. The original sample and all sequencer steps stay in place.';
    $('chop-confirm').returnValue = '';
    $('chop-confirm').showModal();
  }

  function assignOne({ region, index }, destination) {
    if (destination === pad()) {
      $('chop-status').textContent = 'Choose another pad to keep the original sample.';
      return;
    }
    confirm([region], [destination], [index]);
  }

  let destinationBank = 0;
  let destinationPad = null;
  let pendingSlice;
  const destinationDialog = $('slice-destination');
  function renderDestinations() {
    const banks = $('slice-destination-banks');
    const pads = $('slice-destination-pads');
    banks.replaceChildren();
    pads.replaceChildren();
    BANKS.forEach((letter, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'bank-button';
      button.textContent = letter;
      button.setAttribute('aria-label', 'Destination bank ' + letter);
      button.setAttribute('aria-pressed', String(index === destinationBank));
      button.addEventListener('click', () => { destinationBank = index; destinationPad = null; renderDestinations(); banks.children[index].focus(); });
      banks.append(button);
    });
    padSlots(destinationBank).forEach((slot) => {
      const button = document.createElement('button');
      const name = padName(slot);
      button.type = 'button';
      button.className = 'editor-pad';
      button.disabled = slot === pendingSlice.sourcePad;
      button.setAttribute('aria-pressed', String(destinationPad === slot));
      button.setAttribute('aria-label', padLabel(slot) + ' · ' + name + (button.disabled ? ' · source pad' : ''));
      const label = document.createElement('strong');
      const sound = document.createElement('span');
      label.textContent = padLabel(slot);
      sound.textContent = button.disabled ? 'Source' : name;
      button.append(label, sound);
      button.addEventListener('click', () => { destinationPad = slot; renderDestinations(); pads.children[slot % BANK_SIZE].focus(); });
      pads.append(button);
    });
    const send = $('slice-destination-send');
    send.disabled = destinationPad === null;
    send.textContent = destinationPad === null ? 'Send' : (padHasSound(destinationPad) ? 'Replace ' : 'Send to ') + padLabel(destinationPad);
    $('slice-destination-status').textContent = destinationPad === null ? 'Choose a pad.' :
      (padHasSound(destinationPad) ? 'This will replace ' + padName(destinationPad) + ' on ' + padLabel(destinationPad) + '.' : 'Send to empty pad ' + padLabel(destinationPad) + '.') + ' The source sample and sequencer steps stay unchanged.';
  }
  $('chop-send').addEventListener('click', () => {
    if (!picked || !open || mode !== 'assign') return;
    pendingSlice = { sample, part: picked, sourcePad: pad(), settings: { ...trim(), start: 0, end: 1 } };
    destinationBank = bankOf(pendingSlice.sourcePad);
    destinationPad = null;
    $('slice-destination-info').textContent = 'Slice ' + (picked.index + 1) + ' · choose a bank and a pad.';
    renderDestinations();
    destinationDialog.returnValue = '';
    destinationDialog.showModal();
  });
  destinationDialog.addEventListener('close', () => {
    if (destinationDialog.returnValue === 'assign' && pendingSlice && destinationPad !== null &&
        sample === pendingSlice.sample && pad() === pendingSlice.sourcePad && destinationPad !== pendingSlice.sourcePad) {
      const { part, settings, sample: original } = pendingSlice;
      transfer([{ pad: destinationPad, sample: extractSlice(original, part.region, part.index), settings }]);
      $('chop-status').textContent = 'Slice ' + (part.index + 1) + ' sent to ' + padLabel(destinationPad) + '.';
    }
    pendingSlice = undefined;
    destinationPad = null;
  });

  function paintPreview() {
    const highlight = $('chop-highlight');
    const from = preview ? Math.max(0, toView(preview.start)) : 0;
    const to = preview ? Math.min(1, toView(preview.end)) : 0;
    highlight.hidden = to <= from;
    const position = (fraction) => 'calc(' + fraction * 100 + '% + ' + (inset - 2 * inset * fraction) + 'px)';
    highlight.style.left = position(from);
    highlight.style.right = position(1 - to);
    $('chop-stop').disabled = !preview;
    [...$('chop-pieces').children].forEach((button, index) => {
      button.setAttribute('aria-pressed', preview?.index === index);
    });
  }

  function stopPreview() {
    stopAudition();
    preview = undefined;
    paintPreview();
  }

  async function previewRegion(region, index) {
    stopTap();
    const loop = $('chop-loop').checked;
    if (loop && preview?.index === index) {
      stopPreview();
      return;
    }
    const request = { ...region, index };
    preview = request;
    paintPreview();
    const ended = () => {
      if (preview !== request) return;
      preview = undefined;
      paintPreview();
    };
    try { await audition(region, loop, ended); }
    catch (error) {
      if (preview === request) { ended(); onAudioError(error); }
    }
  }

  function stopPlayback() {
    stopTap();
    stopPreview();
  }

  function analysis() {
    if (!cache.has(sample)) cache.set(sample, analyzeSample(sample));
    return cache.get(sample);
  }

  function regions() {
    return sliceRegions(sample, trim(), cuts);
  }

  function positionMarker(marker, fraction) {
    const relative = toView(fraction);
    marker.hidden = relative < -1e-8 || relative > 1 + 1e-8;
    marker.style.left = 'calc(' + relative * 100 + '% + ' + (inset - 2 * inset * relative) + 'px)';
  }

  function viewChanged() {
    $('chop-markers').querySelectorAll('[data-fraction]').forEach((marker) => positionMarker(marker, Number(marker.dataset.fraction)));
    paintPreview();
  }

  function render() {
    if (!sample) return;
    stopPreview();
    const length = duration(sample);
    const { start, end } = trim();
    const parts = regions();
    const markerLayer = $('chop-markers');
    markerLayer.replaceChildren();
    $('chop-pieces').replaceChildren();
    $('chop-send').disabled = mode !== 'assign' || !picked || !open;
    $('chop-reset').disabled = !cuts.length;
    $('chop-time').min = (start * length).toFixed(3);
    $('chop-time').max = (end * length).toFixed(3);
    if (!open) return;
    for (const [partIndex, region] of parts.entries()) {
      if (mode === 'trim' || (partIndex === 0 && mode === 'cut')) continue;
      const fraction = region.start;
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'chop-marker';
      marker.dataset.fraction = fraction;
      positionMarker(marker, fraction);
      const original = fraction * length;
      const index = cuts.findIndex((value) => Math.abs(value - original) < 1e-8);
      const current = cuts[index];
      let pointer;
      marker.textContent = String(partIndex + 1).padStart(2, '0');
      const part = { region, index: partIndex };
      marker.classList.toggle('picked', picked?.index === partIndex);
      if (mode === 'assign') marker.setAttribute('aria-pressed', String(picked?.index === partIndex));
      marker.setAttribute('aria-label', mode === 'cut' ? 'Move or remove cut at ' + original.toFixed(3) + ' seconds' :
        (mode === 'listen' ? 'Listen to slice ' : 'Assign slice ') + (partIndex + 1));
      if (mode !== 'cut') {
        marker.addEventListener('click', () => {
          if (mode === 'listen') void previewRegion(region, partIndex);
          else {
            picked = part;
            $('chop-status').textContent = 'Slice ' + (partIndex + 1) + ' selected. Choose Send to… or tap a destination pad.';
            render();
          }
        });
        if (mode === 'assign') enableDrop(marker, part);
        markerLayer.append(marker);
        continue;
      }
      marker.addEventListener('pointerdown', (event) => {
        if (index < 0 || event.button !== 0) return;
        pointer = { id: event.pointerId, x: event.clientX, moved: false };
        marker.setPointerCapture(event.pointerId);
      });
      marker.addEventListener('pointermove', (event) => {
        if (pointer?.id !== event.pointerId) return;
        if (!pointer.moved && Math.abs(event.clientX - pointer.x) < 3) return;
        pointer.moved = true;
        const before = Math.max(start * length, ...cuts.filter((time, i) => i !== index && time < current));
        const after = Math.min(end * length, ...cuts.filter((time, i) => i !== index && time > current));
        cuts[index] = Math.max(before + MIN_SLICE_SECONDS, Math.min(after - MIN_SLICE_SECONDS, waveformFraction(event.clientX) * length));
        marker.dataset.fraction = cuts[index] / length;
        positionMarker(marker, cuts[index] / length);
      });
      function finish() {
        if (pointer?.moved) render();
        pointer = undefined;
      }
      marker.addEventListener('pointerup', finish);
      marker.addEventListener('pointercancel', finish);
      marker.addEventListener('click', () => {
        cuts = cuts.filter((time) => Math.abs(time / length - fraction) > 1e-8);
        render();
      });
      markerLayer.append(marker);
    }
    if (parts.length < 2) return;
    parts.forEach((region, index) => {
      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'secondary';
      play.setAttribute('aria-label', 'Preview slice ' + (index + 1));
      play.innerHTML = icon('play') + String(index + 1).padStart(2, '0');
      play.setAttribute('aria-pressed', 'false');
      play.addEventListener('click', () => void previewRegion(region, index));
      $('chop-pieces').append(play);
    });
  }

  function toggle(value) {
    if (!value) stopPlayback();
    open = value;
    picked = null;
    hint.textContent = markerHint();
    syncWaveMode();
    render();
  }

  function addCut(time) {
    const length = duration(sample);
    const range = trim();
    if (cuts.length >= MAX_GRID_CUTS) {
      $('chop-status').textContent = 'Limit reached: 32 slices.';
      return;
    }
    if (time - range.start * length < MIN_SLICE_SECONDS || range.end * length - time < MIN_SLICE_SECONDS ||
      cuts.some((other) => Math.abs(time - other) < MIN_SLICE_SECONDS)) {
      $('chop-status').textContent = 'Leave a little space between cuts and trim handles.';
      return;
    }
    picked = null;
    cuts.push(time);
    $('chop-status').textContent = '';
    render();
  }

  $('wave').addEventListener('click', (event) => {
    if (!open || mode === 'assign' || mode === 'trim') return;
    const fraction = waveformFraction(event.clientX);
    if (mode === 'listen') {
      const parts = regions();
      const index = parts.findIndex(({ start, end }, i) =>
        fraction >= start && (fraction < end || (i === parts.length - 1 && fraction === end)));
      if (index >= 0) void previewRegion(parts[index], index);
    } else if (style.value === 'tap') dropTapMarker();
    else addCut(duration(sample) * fraction);
  });
  $('chop-loop').addEventListener('change', stopPreview);
  $('chop-stop').addEventListener('click', stopPreview);
  $('chop-add').addEventListener('submit', (event) => {
    event.preventDefault();
    const at = $('chop-time').valueAsNumber;
    if (Number.isFinite(at)) {
      if (mode === 'trim') setMode('cut');
      addCut(at);
    }
  });
  $('chop-reset').addEventListener('click', () => { cuts = []; picked = null; $('chop-status').textContent = ''; render(); });
  $('chop-auto').addEventListener('click', () => {
    if (mode === 'trim') setMode('cut');
    const length = duration(sample);
    const range = trim();
    picked = null;
    const start = range.start * length;
    const end = range.end * length;
    const name = style.value;
    if (name === 'attacks') cuts = automaticCuts(analysis().hits, start, end);
    else if (name === 'beat') cuts = gridCuts(start, end, tempo(), Number($('chop-division').value));
    else if (name === 'bars') cuts = barCuts(start, end, tempo(), beatsPerBar(), Number($('chop-bars').value));
    else if (name === 'equal') cuts = equalCuts(start, end, Number($('chop-count').value));
    else return;
    $('chop-status').textContent = cuts.length ? (cuts.length + 1) + ' slices. Use Select to choose a slice.' :
      (name === 'attacks' ? 'No clear attacks found.' : 'The trim is too short for this setting.');
    render();
  });
  $('chop-confirm').addEventListener('close', () => {
    if (target && $('chop-confirm').returnValue === 'assign') {
      const { sample: original, parts, destinations, settings, indices, single } = target;
      transfer(parts.map((region, index) => ({ pad: destinations[index], sample: extractSlice(original, region, indices?.[index] ?? index), settings: { ...settings } })));
      if (!single) { cuts = []; render(); }
    }
    target = undefined;
  });
  $('sample-tempo').addEventListener('click', () => {
    const bpm = sample?.bpm ?? analysis().bpm;
    if (bpm) applyTempo(bpm);
  });

  function enableDrop(marker, part) {
    let drag;
    let frame;
    function highlight() {
      drag.over?.classList.remove('slice-drop');
      drag.over = document.elementFromPoint(drag.clientX, drag.clientY)?.closest('#editor-pads [data-destination]');
      drag.over?.classList.add('slice-drop');
    }
    function scrollNearEdge() {
      if (!drag?.moved) return;
      const y = drag.clientY;
      const margin = 56;
      const step = y > innerHeight - margin ? 9 : y < margin ? -9 : 0;
      if (step) { window.scrollBy(0, step); highlight(); }
      frame = requestAnimationFrame(scrollNearEdge);
    }
    marker.addEventListener('pointerdown', (event) => {
      if (!available() || event.button !== 0) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      marker.setPointerCapture(event.pointerId);
    });
    marker.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId) return;
      if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      drag.moved = true;
      if (!drag.ghost) {
        drag.ghost = document.createElement('span');
        drag.ghost.className = 'slice-drag-ghost';
        drag.ghost.textContent = 'Slice ' + (part.index + 1);
        document.body.append(drag.ghost);
        frame = requestAnimationFrame(scrollNearEdge);
      }
      drag.clientX = event.clientX;
      drag.clientY = event.clientY;
      drag.ghost.style.left = event.clientX + 'px';
      drag.ghost.style.top = event.clientY + 'px';
      highlight();
    });
    function finish(event) {
      if (drag?.id !== event.pointerId) return;
      const { over, moved, ghost } = drag;
      drag = null;
      cancelAnimationFrame(frame);
      ghost?.remove();
      over?.classList.remove('slice-drop');
      if (!moved) return;
      if (event.type === 'pointerup' && over) assignOne(part, Number(over.dataset.destination));
      // Remove the marker after a drag so its synthesized click cannot arm a slice.
      render();
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) marker.addEventListener(type, finish);
  }

  return {
    stopPlayback,
    open() { if (!open && sample) toggle(true); },
    close() { if (open) toggle(false); else stopPlayback(); },
    assignTo(destination) {
      if (!open || mode !== 'assign' || !picked) return false;
      assignOne(picked, destination);
      return true;
    },
    change(next) {
      if (sample === next && sourcePad === pad()) return;
      sample = next;
      sourcePad = pad();
      cuts = [];
      $('chop-time').value = '';
      $('chop-status').textContent = '';
      toggle(false);
      const badge = $('sample-tempo');
      badge.disabled = true;
      badge.textContent = 'BPM …';
      const update = () => {
        if (sample !== next || sourcePad !== pad()) return;
        const bpm = sample.bpm ?? analysis().bpm;
        badge.disabled = !bpm;
        badge.textContent = bpm ? '≈ ' + bpm + ' BPM' : 'BPM —';
        badge.title = bpm ? 'Use estimated sample tempo for the project' : 'No reliable tempo found in this sample';
      };
      if (cache.has(sample)) update();
      else if (typeof requestIdleCallback === 'function') requestIdleCallback(update, { timeout: 350 });
      else setTimeout(update, 0);
    },
    viewChanged,
    trimChanged() {
      if (!open || !sample) return;
      stopTap();
      const { start, end } = trim();
      const length = duration(sample);
      picked = null;
      cuts = cuts.filter((cut) => cut - start * length >= MIN_SLICE_SECONDS && end * length - cut >= MIN_SLICE_SECONDS);
      render();
    },
  };
}
